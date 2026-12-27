# Notas: Billing GCP e Modelos Vertex AI

Registro do diagnóstico feito ao testar a tool `perguntar` do servidor MCP `ai-researcher`.

## 1. Problema encontrado

Ao chamar a tool `perguntar`, o servidor MCP retornou apenas a mensagem genérica:

> `Não foi possível processar a pergunta no momento. Tente novamente em instantes.`

Isso acontece porque `packages/mcp-server/src/server.ts` captura qualquer exceção lançada por `getGraph()` / `graph.invoke()`, faz `console.error` e devolve `GENERIC_ERROR_MESSAGE` ao cliente MCP.

Reproduzindo o grafo diretamente com o `.env` local (`getDefaultGraph().invoke(...)`), foi possível isolar a causa real:

- **Postgres (`pgvector`) e embeddings (`gemini-embedding-001`) — OK:** o banco local respondeu normalmente e recuperou os documentos (ex.: `VALE 3T26`, receita líquida de **R$ 54,5 bilhões**).
- **Nó `grade` (`MODEL_GRADE=gemini-3.5-flash-lite`) — HTTP 403 `PERMISSION_DENIED`:**
  ```text
  Access requires an eligible paid billing account in a supported region, subject to our terms and policies.
  ```
- **Nó `answer` (`MODEL_ANSWER=gemini-3.6-flash`) — HTTP 404 `NOT_FOUND`:**
  ```text
  Publisher model `projects/josenelson-unipds-capstone/locations/global/publishers/google/models/gemini-3.6-flash` was not found or your project does not have access to it.
  ```

## 2. Por que isso acontece com os créditos iniciais (Free Trial)

Mesmo com o billing ativo e os créditos iniciais do **Google Cloud Free Trial**, a conta ainda é tratada como conta de avaliação. A Vertex AI bloqueia o acesso aos modelos Gemini mais recentes até que a conta seja convertida para uma **conta de faturamento paga (pay-as-you-go)** em uma região suportada.

## 3. O que acontece com os créditos ao fazer upgrade para conta paga

De acordo com a documentação oficial do Google Cloud Free Trial:

- **Ordem de uso:** os créditos promocionais restantes **permanecem na conta** e são consumidos **primeiro**, antes de qualquer cobrança no cartão de crédito.
- **Validade:** a data de expiração original dos créditos (normalmente 90 dias a partir da abertura da conta) **não muda** — eles expiram quando chegam a zero ou nessa data, o que ocorrer primeiro.
- **Quando o cartão é cobrado:** apenas **depois que os créditos acabam ou expiram** (ou em eventuais produtos/serviços não cobertos pelos créditos promocionais ou pelo Free Tier).
- **Free Tier:** o acesso ao Free Tier (*Always Free*) continua mantido normalmente.

> **Atenção:** alertas de orçamento (*Budget Alerts*) apenas notificam — eles **não** bloqueiam gastos automaticamente.

## 4. Resultado dos testes de modelos (conta Free Trial)

Projeto: `josenelson-unipds-capstone`

| Grupo | Região | Modelos testados | Status | Motivo |
| --- | --- | --- | --- | --- |
| Gemini 3.x / 4.x / Helium | `global` | `gemini-3-flash-preview`, `gemini-3.1-flash-lite`, `gemini-3.1-pro-preview`, `gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.7-flash`, `gemini-3.8-flash`, `gemini-4-argon`, `gemini-4-carbon`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-helium` | `403` | Exigem conta de faturamento **paga** elegível |
| Legados / indisponíveis | `global` | `gemini-1.5-pro-002`, `gemini-2.0-flash`, `gemini-2.0-flash-lite`, `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro`, `gemini-3.0-flash`, `gemini-3.6-flash` | `404` | Não encontrados / sem acesso |
| Outras regiões | `us-central1`, `us-east1`, `southamerica-east1`, `europe-west1` | `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.5-flash-lite` | `404` | Não encontrados / sem acesso |
| Omni | `global` | `gemini-omni-1.1-flash-preview`, `gemini-omni-1.2-flash` | `400` | Apenas *Interactions API* (incompatíveis com `ChatVertexAI`) |
| Embeddings | `GOOGLE_CLOUD_EMBEDDING_LOCATION` | `gemini-embedding-001` | OK | Único modelo que respondeu normalmente |

Conclusão: **nenhum** modelo generativo compatível com `ChatVertexAI` (`:generateContent`) funcionou na conta Free Trial. `GOOGLE_CLOUD_LOCATION=global` deve ser mantido.

## 5. Checklist para resolver depois

- [ ] Acessar o [Console de Faturamento do Google Cloud](https://console.cloud.google.com/billing) e selecionar a conta vinculada ao projeto `josenelson-unipds-capstone`.
- [ ] Clicar em **ativar conta completa / fazer upgrade para conta paga** (*Upgrade* / *Activate full account*) e conferir as condições exibidas na tela.
- [ ] Verificar se há pendências de **verificação do cartão** ou **identidade** no perfil de faturamento.
- [ ] Confirmar que o **país do perfil de faturamento** é suportado pela Vertex AI (evitar VPN/proxy).
- [ ] Criar um **Budget Alert** baixo (ex.: R$ 20–50) para acompanhamento de gastos.
- [ ] Aguardar alguns minutos para propagação das permissões nos endpoints da Vertex AI.
- [ ] No `.env`, trocar `MODEL_ANSWER` de `gemini-3.6-flash` (`404`) para um modelo disponível no catálogo (ex.: `gemini-3.5-flash`, `gemini-3.7-flash` ou `gemini-3.8-flash`). Manter `MODEL_GRADE=gemini-3.5-flash-lite` e `GOOGLE_CLOUD_LOCATION=global`.
- [ ] Reiniciar o servidor MCP `ai-researcher` para recarregar o `.env`.
- [ ] Testar novamente a tool `perguntar`:
  > `Usando a tool perguntar do servidor ai-researcher, qual foi a receita líquida da Vale no último trimestre?`

## 6. Alternativa (sem upgrade para conta paga)

Se preferir não ativar a conta paga no GCP, é possível adaptar `packages/agent/src/runtime.ts` para usar outro provedor de LLM nos nós `grade` e `answer` (ex.: Gemini Developer API / Google AI Studio com `GOOGLE_API_KEY` ou modelo local via Ollama), mantendo os embeddings em `gemini-embedding-001`.
