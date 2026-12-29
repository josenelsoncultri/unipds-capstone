# AI Researcher

> [!IMPORTANT]
> **Aviso regulatório:** Este assistente apresenta informações públicas, não recomendação de investimento.
> Os dados financeiros utilizados provêm de fontes públicas (como documentos ITR da CVM e resultados públicos de busca na web) e têm finalidade estritamente informativa e educacional.

Assistente de pesquisa financeira fundamentado em documentos públicos de 20 empresas brasileiras (dados ITR da CVM), construído como um monorepo TypeScript com **RAG corretivo** em LangGraph, streaming via Server-Sent Events (SSE), citações obrigatórias, servidor **MCP** (Model Context Protocol) e observabilidade via OpenTelemetry/Langfuse.

---

## Visão geral

O projeto resolve perguntas sobre resultados financeiros públicos (ex.: *"Qual foi a receita líquida da Vale no 3T25?"*) combinando busca vetorial local (`pgvector`) com um ciclo de autocorreção:

1. **Recupera** trechos relevantes do corpus da CVM armazenado no PostgreSQL com `pgvector`.
2. **Avalia (`grade`)** se o contexto recuperado é suficiente para responder à pergunta.
3. **Busca na web (`webSearch`)** caso o contexto seja insuficiente e o limite de iterações (`MAX_ITERATIONS = 2`) não tenha sido atingido, protegida por *retry* com *backoff* exponencial e *circuit breaker*, persistindo os novos trechos no banco.
4. **Responde (`answer`)** gerando texto fundamentado com citações das fontes e *guardrail* para ausência de evidências.

### Estrutura do monorepo

| Pacote / Pasta | Responsabilidade |
| --- | --- |
| `apps/web` | Frontend Angular (SPA) com chat em streaming SSE, citações e painel do pipeline do agente |
| `apps/api` | API Fastify (`/api/health`, `/api/metrics`, `/api/chat`, `/api/mcp`) com rate limit, budget diário de tokens e erros em `application/problem+json` (RFC 9457) |
| `packages/agent` | Grafo LangGraph (`agentGraph`), embeddings Vertex AI, clientes LLM, provedores de busca resilientes, schema Drizzle/pgvector e observabilidade Langfuse |
| `packages/contracts` | Contratos Zod e tipos TypeScript compartilhados entre API e frontend |
| `packages/corpus` | Coleta e normalização de ITRs públicos da CVM (20 empresas da B3) |
| `packages/mcp-server` | Exposição do agente via protocolo MCP (`stdio` e plugin HTTP `/api/mcp`) |
| `infra/` | Dockerfiles (`api.Dockerfile`, `web.Dockerfile`), `nginx.conf` e documentação de provisionamento GCP |
| `.github/workflows/` | Pipeline de CI/CD (`deploy.yml`) com autenticação via Workload Identity Federation (WIF) |

### Principais características técnicas

- **RAG Corretivo (`@langchain/langgraph`)**: loop controlado `retrieve → grade → webSearch → retrieve` limitado a `MAX_ITERATIONS = 2`.
- **Resiliência na busca web**: `comResiliencia()` aplica até 3 tentativas com *backoff* exponencial (base 200 ms) e *circuit breaker* (abre após 3 falhas consecutivas, resfriamento de 30 s).
- **Observabilidade e controle de custo**: integração opcional com **Langfuse** via OpenTelemetry, métricas Prometheus em `/api/metrics`, *rate limit* (`@fastify/rate-limit`) e *budget* diário de tokens.
- **Modo demonstração (`DEMO=true`)**: executa o grafo localmente com fixtures sem depender de Postgres ou Vertex AI.
- **Erros padronizados**: respostas de erro em formato `application/problem+json`.

---

## 1. Arquitetura de infraestrutura completa

A aplicação é publicada no Google Cloud com **Firebase Hosting** servindo o SPA Angular e redirecionando `/api/**` para o **Cloud Run** (`us-central1`). A persistência vetorial fica no **Cloud SQL** (PostgreSQL 16 + `pgvector`) acessado via socket Unix, e as credenciais ficam no **Secret Manager**.

```mermaid
flowchart LR
    subgraph Cliente["Cliente"]
        Browser["Browser (Usuário)\nAngular SPA"]
        McpClient["Cliente MCP Externo"]
    end

    subgraph GCP["Google Cloud Platform (us-central1)"]
        subgraph Hosting["Firebase Hosting"]
            FH["SPA Estático (apps/web)\nrewrite /api/** → Cloud Run\nrewrite ** → /index.html"]
        end

        subgraph Run["Cloud Run — ai-researcher-api"]
            API["Fastify API\n/api/chat (SSE) · /api/health\n/api/metrics · /api/mcp"]
            GraphRuntime["@hero/agent (LangGraph)\nRate Limit · Token Budget"]
            MCP["@hero/mcp-server\nPlugin HTTP"]
            API --> GraphRuntime
            API --> MCP
        end

        subgraph Data["Dados & Segredos"]
            SQL[("Cloud SQL\nai-researcher-db\nPostgres 16 + pgvector 0.8.1")]
            SM["Secret Manager\ndatabase-url · SERPER_API_KEY\nLANGFUSE_*_KEY"]
            AR["Artifact Registry\nrepo: ai-researcher"]
        end

        subgraph AI["Vertex AI"]
            Embed["gemini-embedding-001\n(us-central1)"]
            GradeLLM["gemini-3.5-flash-lite\n(grade)"]
            AnswerLLM["gemini-3.5-flash\n(answer)"]
        end

        subgraph IAM["IAM & WIF"]
            WIF["Workload Identity Federation\ngithub-actions-pool\ngithub-actions-deployer"]
        end
    end

    subgraph External["Serviços Externos"]
        Serper["Serper API\n(Busca Web primária)"]
        GCSE["Google Custom Search\n(Fallback opcional)"]
        Langfuse["Langfuse Cloud\n(Traces OpenTelemetry)"]
        CVM["Dados Abertos CVM\n(ITRs públicos — 20 empresas B3)"]
    end

    Browser -- "HTTPS" --> FH
    FH -- "rewrite /api/**" --> API
    McpClient -- "HTTPS /api/mcp" --> API

    API -- "Unix Socket\n/cloudsql/..." --> SQL
    Run -. "lê em runtime" .-> SM
    AR -- "imagem Docker" --> Run
    WIF -. "autentica deploy" .-> AR
    WIF -. "deploy revisões" .-> Run

    GraphRuntime --> Embed
    GraphRuntime --> GradeLLM
    GraphRuntime --> AnswerLLM
    GraphRuntime -- "retry + circuit breaker" --> Serper
    GraphRuntime -. "fallback" .-> GCSE
    GraphRuntime -. "OTel spans" .-> Langfuse
    CVM -. "coleta offline\n(@hero/corpus)" .-> SQL
```

---

## 2. Grafo do agente como RAG corretivo

O grafo é definido em [`packages/agent/src/graph.ts`](packages/agent/src/graph.ts) e compilado com `StateGraph(ResearchState)`. Quando os documentos recuperados não são suficientes para responder à pergunta, o fluxo desvia para busca web, indexa os novos trechos no banco vetorial e reexecuta a recuperação — até o limite `MAX_ITERATIONS = 2`.

```mermaid
flowchart TB
    Start(["START"]) --> agentGraph

    subgraph agentGraph["agentGraph — RAG Corretivo (LangGraph)"]
        direction TB
        retrieve["retrieve\nEmbedding da pergunta +\nbusca vetorial pgvector"]
        grade["grade\nAvalia suficiência (MODEL_GRADE)\nsufficient · missingAspects"]
        decide{"nextNode\nsufficient ou\niterations >= 2?"}
        webSearch["webSearch\nSerper (retry/backoff + circuit breaker)\n+ embedding + insertWebDocs"]
        answer["answer\nGera resposta com citações\ne guardrail (MODEL_ANSWER)"]

        retrieve --> grade
        grade --> decide
        decide -- "Não (iterations < 2)" --> webSearch
        webSearch --> retrieve
        decide -- "Sim (suficiente ou limite atingido)" --> answer
    end

    agentGraph --> End(["END"])
```

---

## 3. Pipeline de deploy canary

O CI/CD é orquestrado por [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). Todo `push` ou `pull_request` executa build, testes e lint. Apenas pushes em `main` avançam para autenticação sem chave via **Workload Identity Federation**, publicação da imagem no Artifact Registry, deploy no Cloud Run e publicação do frontend no Firebase Hosting.

```mermaid
flowchart TB
    Trigger["Push em main / Pull Request"] --> TestJob

    subgraph CI["CI — Job test (ubuntu-latest)"]
        direction TB
        TestJob["pnpm install --frozen-lockfile\npnpm build · pnpm test · pnpm lint"]
    end

    TestJob --> IsMain{"push em\nrefs/heads/main?"}
    IsMain -- "Não (PR)" --> DonePR(["Fim (validação concluída)"])

    IsMain -- "Sim" --> AuthWIF

    subgraph CD["CD — Job deploy (WIF sem chave estática)"]
        direction TB
        AuthWIF["google-github-actions/auth\nWorkload Identity Federation"]
        DockerBuild["docker build & docker push\nArtifact Registry (api:$SHA)"]
        DeployCR["Deploy Cloud Run\nai-researcher-api (nova revisão)"]
        BuildWeb["pnpm turbo run build\n--filter=@hero/web"]
        DeployFH["Firebase Hosting deploy\n(--only hosting)"]

        AuthWIF --> DockerBuild --> DeployCR --> BuildWeb --> DeployFH
    end

    DeployCR -. "rollout canary recomendado" .-> Canary

    subgraph Canary["Estratégia Canary no Cloud Run"]
        direction TB
        Split10["Split de tráfego:\n10% nova revisão · 90% estável"]
        Probe["Verificação de saúde:\n/api/health · /api/metrics\npnpm capstone:check"]
        Healthy{"Métricas e\nhealth OK?"}
        Promote["Promove gradualmente:\n50% → 100% nova revisão"]
        Rollback["Rollback imediato:\n100% revisão anterior"]

        Split10 --> Probe --> Healthy
        Healthy -- "Sim" --> Promote
        Healthy -- "Não" --> Rollback
    end
```

> [!NOTE]
> O workflow atual em `.github/workflows/deploy.yml` publica a nova revisão diretamente no serviço `ai-researcher-api`. O bloco **Estratégia Canary no Cloud Run** documenta o fluxo de divisão gradual de tráfego (revisões com tags / `--no-traffic` e `update-traffic`) para evolução segura em produção.

---

## Como executar localmente

### Pré-requisitos

- **Node.js** `>= 24`
- **pnpm** `11.20.0` (ou via Corepack)
- **Docker** e Docker Compose (para PostgreSQL + `pgvector`)

### Comandos principais

```bash
# Instalar dependências
pnpm install

# Subir banco local e executar migrações + seed
pnpm db:generate

# Ambiente de desenvolvimento (todos os pacotes via Turborepo)
pnpm dev

# Build, testes e lint
pnpm build
pnpm test
pnpm lint

# Coletar corpus público da CVM
pnpm collect

# Verificar ambiente publicado ou local
pnpm capstone:check --url https://seu-projeto.web.app
```

### Variáveis de ambiente

Copie `.env.example` para `.env` e ajuste os valores necessários:

- **Banco e Vertex AI**: `DATABASE_URL`, `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`, `GOOGLE_CLOUD_EMBEDDING_LOCATION`, `MODEL_GRADE`, `MODEL_ANSWER`, `MODEL_EMBEDDING`
- **Busca web**: `SEARCH_PROVIDER` (`serper`), `SERPER_API_KEY`
- **Observabilidade (opcional)**: `LANGFUSE_BASE_URL`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`
- **Modo offline de demonstração**: `DEMO=true`

Para detalhes completos de provisionamento na nuvem e configuração das variáveis do GitHub Actions, consulte [`infra/README.md`](infra/README.md).

---

## Licença

MIT — veja o arquivo [`LICENSE`](LICENSE).
