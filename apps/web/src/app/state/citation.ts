export interface Citation {
  label: string;
  url: string;
  source: string;
  period?: string;
}

export interface ParsedAnswer {
  body: string;
  citations: Citation[];
}

export const LOCAL_CVM_SOURCE = 'Base local (CVM)';

const SOURCES_BLOCK_REGEX = /(?:^|\r?\n\r?\n|\r?\n)Fontes:\s*(?:\r?\n([\s\S]*))?$/;
const LINE_WITH_URL_REGEX = /^(.*?)\s*(?:[—–-]\s+|\s+)(https?:\/\/\S+)\s*$/;
const CVM_LABEL_REGEX = /^[A-Z0-9]+\s*[·—–-]\s*(.+?\(data-base:?\s*[^)]+\))$/i;

function extractHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function parseCitationLine(rawLine: string): Citation | null {
  const line = rawLine.trim().replace(/^[-*•]\s*/, '');
  if (!line || line === '(nenhuma fonte recuperada)') {
    return null;
  }

  const match = line.match(LINE_WITH_URL_REGEX);
  if (!match) {
    return null;
  }

  const label = match[1].trim().replace(/\s*[—–-]\s*$/, '');
  const url = match[2].trim();
  const cvmMatch = label.match(CVM_LABEL_REGEX);

  if (cvmMatch) {
    return {
      label,
      url,
      source: LOCAL_CVM_SOURCE,
      period: cvmMatch[1].trim(),
    };
  }

  return {
    label,
    url,
    source: extractHostname(url),
  };
}

/**
 * Separa o corpo da resposta do bloco final `Fontes:` e extrai uma `Citation` por linha.
 */
export function parseAnswer(answerText: string): ParsedAnswer {
  const match = answerText.match(SOURCES_BLOCK_REGEX);
  if (!match || match.index === undefined) {
    return { body: answerText.trim(), citations: [] };
  }

  const body = answerText.slice(0, match.index).trim();
  const sourcesBlock = match[1] ?? '';
  const citations = sourcesBlock
    .split(/\r?\n/)
    .map((line) => parseCitationLine(line))
    .filter((citation): citation is Citation => citation !== null);

  return { body, citations };
}
