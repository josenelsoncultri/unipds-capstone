import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Empresa, LinhaCvm } from '../types.js';

vi.mock('./fetch-cvm.js', () => ({
  ArquivoCvmNaoEncontradoError: class ArquivoCvmNaoEncontradoError extends Error {},
  baixarEDescompactar: vi.fn(async (tipo: string, ano: number) => `/mock/${tipo}/${ano}`),
}));

vi.mock('./parse-csv.js', () => ({
  parseCsvCvm: vi.fn(() => []),
}));

import { parseCsvCvm } from './parse-csv.js';
import {
  buscarConta,
  buscarContaPorDescricao,
  candidatosTrimestres,
  coletarUltimosTrimestres,
  demonstrativosDaEmpresa,
  escolherMaiorVersao,
  inicioTrimestreIso,
  periodEndIso,
  periodoLabel,
  subtrairValorConta,
  type DemonstrativosAno,
} from './select-quarters.js';

const mockParseCsvCvm = vi.mocked(parseCsvCvm);

function linha(overrides: Partial<LinhaCvm> = {}): LinhaCvm {
  return {
    CD_CVM: '004170',
    DT_REFER: '2025-09-30',
    DT_INI_EXERC: '2025-07-01',
    ORDEM_EXERC: 'ÚLTIMO',
    VERSAO: '1',
    CD_CONTA: '3.01',
    DS_CONTA: 'Receita de Venda de Bens e/ou Serviços',
    ST_CONTA_FIXA: 'S',
    VL_CONTA: '100',
    ESCALA_MOEDA: 'MIL',
    ...overrides,
  };
}

function anoVazio(): DemonstrativosAno {
  return {
    bpaCon: new Map(),
    bpaInd: new Map(),
    bppCon: new Map(),
    bppInd: new Map(),
    dreCon: new Map(),
    dreInd: new Map(),
    dfcCon: new Map(),
    dfcInd: new Map(),
  };
}

describe('demonstrativosDaEmpresa (fallback consolidado/individual)', () => {
  it('prefere demonstrativos consolidados quando DRE consolidada existe', () => {
    const ano = anoVazio();
    const bpaCon = [linha({ CD_CONTA: '1', VL_CONTA: '1000' })];
    const bppCon = [linha({ CD_CONTA: '2.03', VL_CONTA: '500' })];
    const dreCon = [linha({ CD_CONTA: '3.01', VL_CONTA: '200' })];
    const dfcCon = [linha({ CD_CONTA: '6.01', VL_CONTA: '50' })];

    ano.bpaCon.set('004170', bpaCon);
    ano.bppCon.set('004170', bppCon);
    ano.dreCon.set('004170', dreCon);
    ano.dfcCon.set('004170', dfcCon);
    // Mesmo havendo individual, não deve misturar
    ano.bpaInd.set('004170', [linha({ CD_CONTA: '1', VL_CONTA: '999' })]);
    ano.dreInd.set('004170', [linha({ CD_CONTA: '3.01', VL_CONTA: '999' })]);

    const res = demonstrativosDaEmpresa(ano, '004170');
    expect(res).toEqual({ bpa: bpaCon, bpp: bppCon, dre: dreCon, dfc: dfcCon });
  });

  it('cai para individual quando consolidado está ausente ou vazio, sem misturar variantes', () => {
    const ano = anoVazio();
    ano.dreCon.set('025581', []); // vazio
    ano.bpaCon.set('025581', [linha({ CD_CVM: '025581', VL_CONTA: '9999' })]); // não deve ser usado

    const bpaInd = [linha({ CD_CVM: '025581', CD_CONTA: '1', VL_CONTA: '800' })];
    const dreInd = [linha({ CD_CVM: '025581', CD_CONTA: '3.01', VL_CONTA: '300' })];
    ano.bpaInd.set('025581', bpaInd);
    ano.dreInd.set('025581', dreInd);

    const res = demonstrativosDaEmpresa(ano, '025581');
    expect(res).toEqual({ bpa: bpaInd, bpp: [], dre: dreInd, dfc: [] });
  });

  it('retorna undefined quando a empresa não possui DRE consolidada nem individual', () => {
    const ano = anoVazio();
    ano.bpaCon.set('000001', [linha({ CD_CVM: '000001' })]);
    expect(demonstrativosDaEmpresa(ano, '000001')).toBeUndefined();
  });
});

describe('escolherMaiorVersao e buscarConta (versão retificada)', () => {
  it('retorna undefined para lista vazia', () => {
    expect(escolherMaiorVersao([])).toBeUndefined();
  });

  it('seleciona a maior versão numérica (10 > 2, não ordem lexicográfica)', () => {
    const v1 = linha({ VERSAO: '1', VL_CONTA: '100' });
    const v2 = linha({ VERSAO: '2', VL_CONTA: '200' });
    const v10 = linha({ VERSAO: '10', VL_CONTA: '1000' });

    expect(escolherMaiorVersao([v1, v10, v2])).toBe(v10);
  });

  it('filtra por CD_CONTA, DT_REFER, ORDEM_EXERC e DT_INI_EXERC opcional', () => {
    const linhas = [
      linha({ CD_CONTA: '3.01', VERSAO: '1', VL_CONTA: '100' }),
      linha({ CD_CONTA: '3.01', VERSAO: '3', VL_CONTA: '150' }),
      linha({
        CD_CONTA: '3.01',
        ORDEM_EXERC: 'PENÚLTIMO',
        DT_INI_EXERC: '2024-07-01',
        VERSAO: '5',
        VL_CONTA: '90',
      }),
      linha({ CD_CONTA: '3.01', DT_INI_EXERC: '2025-01-01', VERSAO: '9', VL_CONTA: '400' }),
    ];

    expect(buscarConta(linhas, '3.01', '2025-09-30', 'ÚLTIMO', '2025-07-01')?.VL_CONTA).toBe('150');
    expect(buscarConta(linhas, '3.01', '2025-09-30', 'PENÚLTIMO', '2024-07-01')?.VL_CONTA).toBe(
      '90',
    );
    expect(buscarConta(linhas, '3.01', '2025-09-30', 'ÚLTIMO')?.VL_CONTA).toBe('400');
  });
});

describe('buscarContaPorDescricao (posição de conta por setor)', () => {
  const descricoes = [
    'Lucro/Prejuízo Consolidado do Período',
    'Lucro ou Prejuízo Líquido Consolidado do Período',
  ];

  it('encontra lucro líquido independente do código variar entre setores (3.09 banco vs 3.11 indústria)', () => {
    const banco = [
      linha({
        CD_CONTA: '3.09',
        DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
        VL_CONTA: '10500',
      }),
    ];
    const industria = [
      linha({
        CD_CONTA: '3.11',
        DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
        VL_CONTA: '14671',
      }),
    ];

    expect(
      buscarContaPorDescricao(banco, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01')?.CD_CONTA,
    ).toBe('3.09');
    expect(
      buscarContaPorDescricao(industria, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01')
        ?.CD_CONTA,
    ).toBe('3.11');
  });

  it('ignora linhas que não são fixas da taxonomia (ST_CONTA_FIXA !== S)', () => {
    const linhas = [
      linha({
        CD_CONTA: '3.11',
        DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
        ST_CONTA_FIXA: 'N',
      }),
    ];

    expect(
      buscarContaPorDescricao(linhas, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01'),
    ).toBeUndefined();
  });

  it('prefere o código mais raso (menos pontos) e desempata pela maior versão', () => {
    const linhas = [
      linha({
        CD_CONTA: '3.11.01',
        DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
        VERSAO: '9',
        VL_CONTA: '999',
      }),
      linha({
        CD_CONTA: '3.11',
        DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
        VERSAO: '1',
        VL_CONTA: '100',
      }),
      linha({
        CD_CONTA: '3.11',
        DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
        VERSAO: '2',
        VL_CONTA: '250',
      }),
    ];

    const res = buscarContaPorDescricao(linhas, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01');
    expect(res?.CD_CONTA).toBe('3.11');
    expect(res?.VL_CONTA).toBe('250');
  });
});

describe('subtrairValorConta', () => {
  it('subtrai mantendo a mesma escala monetária', () => {
    expect(
      subtrairValorConta(
        { valor: 5000, escalaMoeda: 'MIL' },
        { valor: 3200, escalaMoeda: 'MIL' },
      ),
    ).toEqual({ valor: 1800, escalaMoeda: 'MIL' });
  });

  it('lança erro quando ESCALA_MOEDA diverge entre trimestres', () => {
    expect(() =>
      subtrairValorConta(
        { valor: 5000, escalaMoeda: 'MIL' },
        { valor: 3200000, escalaMoeda: 'UNIDADE' },
      ),
    ).toThrow(/ESCALA_MOEDA divergente/);
  });
});

describe('matemática de datas e trimestres', () => {
  it('calcula o último dia do mês corretamente, incluindo anos bissextos', () => {
    expect(periodEndIso(2024, 2)).toBe('2024-02-29'); // bissexto
    expect(periodEndIso(2025, 2)).toBe('2025-02-28'); // não bissexto
    expect(periodEndIso(2000, 2)).toBe('2000-02-29'); // século divisível por 400
    expect(periodEndIso(1900, 2)).toBe('1900-02-28'); // século não divisível por 400
    expect(periodEndIso(2025, 3)).toBe('2025-03-31');
    expect(periodEndIso(2025, 6)).toBe('2025-06-30');
    expect(periodEndIso(2025, 9)).toBe('2025-09-30');
    expect(periodEndIso(2025, 12)).toBe('2025-12-31');
  });

  it('calcula o início ISO de cada trimestre', () => {
    expect(inicioTrimestreIso(2025, 3)).toBe('2025-01-01');
    expect(inicioTrimestreIso(2025, 6)).toBe('2025-04-01');
    expect(inicioTrimestreIso(2025, 9)).toBe('2025-07-01');
    expect(inicioTrimestreIso(2025, 12)).toBe('2025-10-01');
  });

  it('formata o label do trimestre', () => {
    expect(periodoLabel(3, 2025)).toBe('1T25');
    expect(periodoLabel(6, 2025)).toBe('2T25');
    expect(periodoLabel(9, 2025)).toBe('3T25');
    expect(periodoLabel(12, 2025)).toBe('4T25');
    expect(periodoLabel(12, 2009)).toBe('4T09');
  });

  it('gera candidatos de trimestres em ordem reversa cruzando a virada de ano em UTC', () => {
    expect(candidatosTrimestres(new Date('2025-02-15T23:59:59.000Z'), 5)).toEqual([
      { ano: 2025, mes: 3 },
      { ano: 2024, mes: 12 },
      { ano: 2024, mes: 9 },
      { ano: 2024, mes: 6 },
      { ano: 2024, mes: 3 },
    ]);
  });
});

describe('coletarUltimosTrimestres — subtração YTD do 4º trimestre', () => {
  const empresa: Empresa = {
    ticker: 'VALE',
    razaoSocial: 'Vale S.A.',
    cdCvm: '004170',
    setor: 'Extração Mineral',
  };

  beforeEach(() => {
    mockParseCsvCvm.mockReset();
  });

  it('subtrai o YTD do 3T (ITR) do acumulado anual (DFP) para contas de fluxo e mantém saldos do DFP', async () => {
    // Usa ano 2024 para não colidir com cache de outros testes
    mockParseCsvCvm.mockImplementation((caminho: string) => {
      if (caminho.includes('dfp') && caminho.includes('BPA_con')) {
        return [
          linha({
            DT_REFER: '2024-12-31',
            DT_INI_EXERC: undefined,
            CD_CONTA: '1',
            VL_CONTA: '500000',
          }),
        ];
      }
      if (caminho.includes('dfp') && caminho.includes('BPP_con')) {
        return [
          linha({
            DT_REFER: '2024-12-31',
            DT_INI_EXERC: undefined,
            CD_CONTA: '2.03',
            DS_CONTA: 'Patrimônio Líquido Consolidado',
            VL_CONTA: '220000',
          }),
        ];
      }
      if (caminho.includes('dfp') && caminho.includes('DRE_con')) {
        return [
          linha({
            DT_REFER: '2024-12-31',
            DT_INI_EXERC: '2024-01-01',
            CD_CONTA: '3.01',
            VL_CONTA: '1000',
          }),
          linha({
            DT_REFER: '2024-12-31',
            DT_INI_EXERC: '2024-01-01',
            CD_CONTA: '3.03',
            VL_CONTA: '400',
          }),
          linha({
            DT_REFER: '2024-12-31',
            DT_INI_EXERC: '2024-01-01',
            CD_CONTA: '3.11',
            DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
            VL_CONTA: '200',
          }),
        ];
      }
      if (caminho.includes('dfp') && caminho.includes('DFC_MI_con')) {
        return [
          linha({
            DT_REFER: '2024-12-31',
            DT_INI_EXERC: '2024-01-01',
            CD_CONTA: '6.01',
            VL_CONTA: '300',
          }),
        ];
      }
      if (caminho.includes('itr') && caminho.includes('DRE_con')) {
        return [
          linha({
            DT_REFER: '2024-09-30',
            DT_INI_EXERC: '2024-01-01',
            CD_CONTA: '3.01',
            VL_CONTA: '700',
          }),
          linha({
            DT_REFER: '2024-09-30',
            DT_INI_EXERC: '2024-01-01',
            CD_CONTA: '3.03',
            VL_CONTA: '250',
          }),
          linha({
            DT_REFER: '2024-09-30',
            DT_INI_EXERC: '2024-01-01',
            CD_CONTA: '3.11',
            DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
            VL_CONTA: '120',
          }),
        ];
      }
      if (caminho.includes('itr') && caminho.includes('DFC_MI_con')) {
        return [
          linha({
            DT_REFER: '2024-09-30',
            DT_INI_EXERC: '2024-01-01',
            CD_CONTA: '6.01',
            VL_CONTA: '210',
          }),
        ];
      }
      return [];
    });

    const resultado = await coletarUltimosTrimestres([empresa], {
      hoje: new Date('2024-12-31T12:00:00.000Z'),
      quantidadeTrimestres: 1,
      candidatosMax: 1,
    });

    expect(resultado).toHaveLength(1);
    expect(resultado[0].period).toBe('4T24');
    expect(resultado[0].periodEnd).toBe('2024-12-31');
    expect(resultado[0].receitaMesmoTrimestreAnoAnterior).toBeUndefined();
    expect(resultado[0].indicadores).toEqual({
      receitaLiquida: { valor: 300, escalaMoeda: 'MIL' },
      lucroBruto: { valor: 150, escalaMoeda: 'MIL' },
      lucroLiquido: { valor: 80, escalaMoeda: 'MIL' },
      ativoTotal: { valor: 500000, escalaMoeda: 'MIL' },
      patrimonioLiquido: { valor: 220000, escalaMoeda: 'MIL' },
      caixaOperacional: { valor: 90, escalaMoeda: 'MIL' },
    });
  });
});
