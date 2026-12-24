import type { FetchPageFn, SearchProvider, SearchResult } from './types.js';

interface DemoFixtureItem extends SearchResult {
  html: string;
}

interface DemoFixture {
  id: string;
  matchers: string[];
  results: DemoFixtureItem[];
}

const DEMO_FIXTURES: DemoFixture[] = [
  {
    id: 'vale',
    matchers: ['vale3', 'vale'],
    results: [
      {
        title: 'Vale (VALE3): sazonalidade de chuvas e menores preços de minério pressionam 1T26',
        snippet:
          'Receita líquida recua na comparação com o 4T25 em função de chuvas sazonais no Sistema Norte e menor preço médio realizado do minério de ferro.',
        url: 'https://demo.local/vale/receita-1t26-guidance',
        html: `<!doctype html>
<html lang="pt-BR">
<body>
  <article>
    <h1>Vale (VALE3): sazonalidade de chuvas e menores preços de minério pressionam 1T26</h1>
    <p>Publicado em 29/04/2026 — Relatório de Demonstração (fixture local).</p>
    <p>A queda da receita líquida da Vale do 4T25 para o 1T26 refletiu principalmente a combinação de menor volume embarcado de minério de ferro — efeito típico do período de chuvas intensas no Sistema Norte (Carajás) — e a acomodação do preço médio realizado da commodity na comparação trimestral.</p>
    <p>Além do efeito sazonal, a companhia destacou manutenção programada em corredores logísticos e menor contribuição temporária de pelotas durante o trimestre.</p>
    <h2>Guidance de produção</h2>
    <p>No comunicado operacional divulgado junto aos resultados, a Vale manteve o guidance de produção de minério de ferro entre 325 e 335 milhões de toneladas para o próximo ano, apoiado pelo avanço do ramp-up de projetos em Capanema e Vargem Grande.</p>
  </article>
</body>
</html>`,
      },
      {
        title:
          'Vale mantém projeção de produção de minério de ferro e reforça disciplina de custos',
        snippet:
          'Administração reafirma meta anual entre 325 Mt e 335 Mt e destaca recuperação esperada de embarques a partir do 2T26.',
        url: 'https://demo.local/vale/guidance-producao',
        html: `<!doctype html>
<html lang="pt-BR">
<body>
  <article>
    <h1>Vale mantém projeção de produção de minério de ferro e reforça disciplina de custos</h1>
    <p>Publicado em 30/04/2026 — Relatório de Demonstração (fixture local).</p>
    <p>Em teleconferência com analistas, a Vale reiterou que o desempenho mais fraco do 1T26 frente ao 4T25 segue o padrão sazonal histórico do setor de mineração no Brasil.</p>
    <p>Para o próximo ano, o guidance de produção permanece em 325 milhões a 335 milhões de toneladas de minério de ferro, com foco em estabilidade operacional e mix de maior teor de ferro.</p>
  </article>
</body>
</html>`,
      },
    ],
  },
  {
    id: 'petrobras',
    matchers: ['petr4', 'petr3', 'petrobras', 'petr'],
    results: [
      {
        title:
          'Petrobras (PETR4) divulga Fato Relevante sobre aprovação de investimentos e produção no pré-sal',
        snippet:
          'Companhia informa entrada em operação de nova plataforma no campo de Búzios e atualização do cronograma de investimentos do plano estratégico.',
        url: 'https://demo.local/petrobras/fato-relevante-2026',
        html: `<!doctype html>
<html lang="pt-BR">
<body>
  <article>
    <h1>Petrobras (PETR4) divulga Fato Relevante sobre aprovação de investimentos e produção no pré-sal</h1>
    <p>Publicado em 15/04/2026 — Comunicado de Demonstração (fixture local).</p>
    <p>Em Fato Relevante arquivado na CVM, a Petrobras anunciou o início de operação de mais uma unidade flutuante de produção, armazenamento e transferência (FPSO) no campo de Búzios, no pré-sal da Bacia de Santos.</p>
    <p>A companhia também atualizou o mercado sobre a aprovação de investimentos em revitalização de campos maduros e reforçou que a política de remuneração aos acionistas segue atrelada à geração de fluxo de caixa livre e ao endividamento bruto dentro da faixa definida no plano estratégico.</p>
  </article>
</body>
</html>`,
      },
      {
        title: 'Fato Relevante Petrobras: atualização do programa de exploração e refino',
        snippet:
          'Conselho aprova novas frentes de eficiência operacional em refinarias e cronograma de paradas programadas.',
        url: 'https://demo.local/petrobras/exploracao-refino',
        html: `<!doctype html>
<html lang="pt-BR">
<body>
  <article>
    <h1>Fato Relevante Petrobras: atualização do programa de exploração e refino</h1>
    <p>Publicado em 22/04/2026 — Comunicado de Demonstração (fixture local).</p>
    <p>A Petrobras comunicou a conclusão de melhorias operacionais em unidades de refino no Sudeste, elevando a capacidade de produção de diesel S-10 e reduzindo o consumo energético específico.</p>
  </article>
</body>
</html>`,
      },
    ],
  },
  {
    id: 'klabin',
    matchers: ['klbn11', 'klbn4', 'klbn3', 'klbn', 'klabin'],
    results: [
      {
        title:
          'Klabin (KLBN11) explica prejuízo no 1T26: resultado financeiro e câmbio pesam no balanço',
        snippet:
          'Apesar do desempenho operacional resiliente em embalagens e celulose, variação cambial sobre dívida em dólar e despesas financeiras levaram ao prejuízo líquido no 1T26.',
        url: 'https://demo.local/klabin/resultado-1t26',
        html: `<!doctype html>
<html lang="pt-BR">
<body>
  <article>
    <h1>Klabin (KLBN11) explica prejuízo no 1T26: resultado financeiro e câmbio pesam no balanço</h1>
    <p>Publicado em 06/05/2026 — Relatório de Demonstração (fixture local).</p>
    <p>O prejuízo líquido reportado pela Klabin no 1T26 foi motivado principalmente pelo resultado financeiro negativo no período, impactado pela variação cambial sobre a parcela da dívida indexada em dólar e por maiores despesas com juros.</p>
    <p>Na frente operacional, a companhia citou ainda paradas programadas de manutenção em unidades de celulose e custos pontuais de madeira e insumos químicos acima da média do ano anterior.</p>
  </article>
</body>
</html>`,
      },
      {
        title: 'Análise 1T26 Klabin: impacto não-caixa do câmbio e retomada gradual de volumes',
        snippet:
          'Efeito cambial sem impacto imediato no caixa explica parte relevante do prejuízo líquido no trimestre.',
        url: 'https://demo.local/klabin/analise-cambio-1t26',
        html: `<!doctype html>
<html lang="pt-BR">
<body>
  <article>
    <h1>Análise 1T26 Klabin: impacto não-caixa do câmbio e retomada gradual de volumes</h1>
    <p>Publicado em 07/05/2026 — Relatório de Demonstração (fixture local).</p>
    <p>Analistas destacaram que parte expressiva do prejuízo da Klabin no 1T26 decorreu de marcação cambial sem efeito imediato no caixa, enquanto a demanda por papelão ondulado e embalagens manteve tendência estável no mercado interno.</p>
  </article>
</body>
</html>`,
      },
    ],
  },
];

const GENERIC_FIXTURE: DemoFixtureItem[] = [
  {
    title: 'Panorama de mercado (modo demonstração)',
    snippet:
      'Resposta genérica local utilizada no modo DEMO=true quando não há fixture específica cadastrada para a empresa consultada.',
    url: 'https://demo.local/generico/panorama-mercado',
    html: `<!doctype html>
<html lang="pt-BR">
<body>
  <article>
    <h1>Panorama de mercado (modo demonstração)</h1>
    <p>Publicado em 01/05/2026 — Fixture genérica local (DEMO=true).</p>
    <p>Não há uma fixture específica cadastrada para o termo pesquisado nesta demonstração offline. Os dados qualitativos externos não estão disponíveis sem consulta ao provedor de busca real.</p>
    <p>Para obter informações atualizadas sobre fatos relevantes, guidance ou contexto macroeconômico, execute a aplicação com o provedor de busca web real (DEMO desabilitado).</p>
  </article>
</body>
</html>`,
  },
];

const FIXTURE_HTML_BY_URL = new Map<string, string>();
for (const fixture of DEMO_FIXTURES) {
  for (const item of fixture.results) {
    FIXTURE_HTML_BY_URL.set(item.url, item.html);
  }
}
for (const item of GENERIC_FIXTURE) {
  FIXTURE_HTML_BY_URL.set(item.url, item.html);
}

function findDemoResults(query: string): DemoFixtureItem[] {
  const normalized = query.toLowerCase();
  const matched = DEMO_FIXTURES.find((fixture) =>
    fixture.matchers.some((matcher) => normalized.includes(matcher)),
  );
  return matched ? matched.results : GENERIC_FIXTURE;
}

export function makeDemoSearchProvider(): SearchProvider {
  return {
    async search(query: string): Promise<SearchResult[]> {
      return findDemoResults(query).map(({ title, snippet, url }) => ({
        title,
        snippet,
        url,
      }));
    },
  };
}

export function makeDemoFetchPage(): FetchPageFn {
  return async (url: string): Promise<string | undefined> => {
    return FIXTURE_HTML_BY_URL.get(url) ?? GENERIC_FIXTURE[0]?.html;
  };
}
