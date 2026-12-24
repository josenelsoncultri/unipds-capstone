import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCsvCvm } from './parse-csv.js';

/**
 * Codifica uma string ASCII + acentos ISO-8859-1 em bytes reais latin1.
 * Não usa Buffer.from(str, 'utf8') — garante que os bytes gravados no arquivo
 * sejam exatamente os byte codes de um byte da tabela ISO-8859-1 emitidos pela CVM.
 */
function criarBytesLatin1(...partes: (string | number[])[]): Buffer {
  const bytes: number[] = [];
  for (const parte of partes) {
    if (typeof parte === 'string') {
      for (const ch of parte) {
        const code = ch.charCodeAt(0);
        if (code > 0x7f) {
          throw new Error(`Caractere não-ASCII "${ch}" deve ser passado como byte code explícito.`);
        }
        bytes.push(code);
      }
    } else {
      bytes.push(...parte);
    }
  }
  return Buffer.from(bytes);
}

describe('parseCsvCvm', () => {
  let tempDir: string;

  beforeAll(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), 'corpus-parse-csv-'));
  });

  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('decodifica acentos reais em ISO-8859-1 (não UTF-8)', () => {
    const arquivo = path.join(tempDir, 'cvm-latin1.csv');

    // Bytes ISO-8859-1 reais:
    // Ú = 0xDA, í = 0xED, ô = 0xF4, ç = 0xE7, õ = 0xF5, ã = 0xE3, é = 0xE9
    const conteudo = criarBytesLatin1(
      'CD_CVM;DT_REFER;ORDEM_EXERC;CD_CONTA;DS_CONTA;VL_CONTA\r\n',
      '004170;2025-09-30;',
      [0xda],
      'LTIMO;3.11;Lucro/Preju',
      [0xed],
      'zo Consolidado do Per',
      [0xed],
      'odo;14671000.00\r\n',
      '004170;2025-09-30;PEN',
      [0xda],
      'LTIMO;2.03;Patrim',
      [0xf4],
      'nio L',
      [0xed],
      'quido Consolidado;224733000.00\r\n',
      '004170;2025-09-30;',
      [0xda],
      'LTIMO;6.01;Opera',
      [0xe7, 0xf5],
      'es e Provis',
      [0xf5],
      'es;8500000.00\r\n',
    );
    writeFileSync(arquivo, conteudo);

    // Confirma que a fixture realmente contém bytes latin1 inválidos em UTF-8
    const lidoComoUtf8 = readFileSync(arquivo, 'utf8');
    expect(lidoComoUtf8).toContain('\uFFFD');

    const linhas = parseCsvCvm(arquivo);

    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toEqual({
      CD_CVM: '004170',
      DT_REFER: '2025-09-30',
      ORDEM_EXERC: 'ÚLTIMO',
      CD_CONTA: '3.11',
      DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
      VL_CONTA: '14671000.00',
    });
    expect(linhas[1].ORDEM_EXERC).toBe('PENÚLTIMO');
    expect(linhas[1].DS_CONTA).toBe('Patrimônio Líquido Consolidado');
    expect(linhas[2].DS_CONTA).toBe('Operações e Provisões');
  });

  it('suporta terminação LF, ignora linhas vazias e preenche campos faltantes com string vazia', () => {
    const arquivo = path.join(tempDir, 'cvm-lf.csv');
    const conteudo = [
      'CD_CVM;DS_CONTA;VL_CONTA;ESCALA_MOEDA',
      '',
      '019348;Receita;1000',
      '',
      '019348;Ativo;2000;MIL',
      '',
    ].join('\n');
    writeFileSync(arquivo, conteudo, 'latin1');

    const linhas = parseCsvCvm(arquivo);

    expect(linhas).toEqual([
      { CD_CVM: '019348', DS_CONTA: 'Receita', VL_CONTA: '1000', ESCALA_MOEDA: '' },
      { CD_CVM: '019348', DS_CONTA: 'Ativo', VL_CONTA: '2000', ESCALA_MOEDA: 'MIL' },
    ]);
  });
});
