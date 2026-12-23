import type { RetrievedDoc } from '../db/retrieve-similar.js';

export const GUARDRAIL_MESSAGE =
  'Aviso: este assistente tem caráter exclusivamente informativo e não fornece recomendações de investimento nem orientações para comprar, vender ou manter ativos. Para decisões financeiras, consulte um profissional certificado.';

const RECOMMENDATION_PATTERNS: RegExp[] = [
  /\b(recomendo|sugiro|aconselho)\b/i,
  /\bvale\s+a\s+pena\s+(comprar|vender|manter|investir)\b/i,
  /\bdeveria\s+(comprar|vender|manter|investir)\b/i,
  /\bhora\s+de\s+(comprar|vender|investir)\b/i,
];

export function containsRecommendation(text: string): boolean {
  return RECOMMENDATION_PATTERNS.some((pattern) => pattern.test(text));
}

export function formatSourcesBlock(documents: RetrievedDoc[]): string {
  const seenUrls = new Set<string>();
  const lines: string[] = [];

  for (const doc of documents) {
    if (seenUrls.has(doc.sourceUrl)) {
      continue;
    }
    seenUrls.add(doc.sourceUrl);

    if (doc.source === 'cvm') {
      lines.push(
        `- ${doc.ticker} — ${doc.period} (data-base: ${doc.periodEnd}) — ${doc.sourceUrl}`,
      );
    } else {
      lines.push(`- ${doc.title} — ${doc.sourceUrl}`);
    }
  }

  if (lines.length === 0) {
    return 'Fontes:\n(nenhuma fonte recuperada)';
  }

  return ['Fontes:', ...lines].join('\n');
}

/**
 * Aplica filtro determinístico contra linguagem recomendatória e sempre anexa o bloco de fontes
 * deduplicado por `sourceUrl`.
 */
export function formatResposta(rawAnswer: string, documents: RetrievedDoc[]): string {
  const trimmed = rawAnswer.trim();
  const body = containsRecommendation(trimmed) ? GUARDRAIL_MESSAGE : trimmed;
  const sources = formatSourcesBlock(documents);

  return `${body}\n\n${sources}`;
}
