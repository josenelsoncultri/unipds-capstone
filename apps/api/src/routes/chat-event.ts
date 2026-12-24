export type DocumentSummary =
  | {
      source: 'cvm';
      ticker: string;
      period: string;
      periodEnd: string;
      sourceUrl: string;
      distance: number;
    }
  | {
      source: 'web';
      title: string;
      sourceUrl: string;
      distance: number;
    };

export type ChatEvent =
  | { node: 'retrieve'; documents: DocumentSummary[] }
  | {
      node: 'grade';
      sufficient: boolean;
      missingAspects: string[];
      iterations: number;
    }
  | { node: 'webSearch' }
  | { node: 'answer'; answer: string }
  | { node: 'error'; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function summarizeDocument(doc: unknown): DocumentSummary | null {
  if (!isRecord(doc)) return null;

  const sourceUrl = typeof doc.sourceUrl === 'string' ? doc.sourceUrl : '';
  const distance = typeof doc.distance === 'number' ? doc.distance : 0;

  if (doc.source === 'web') {
    return {
      source: 'web',
      title: typeof doc.title === 'string' ? doc.title : '',
      sourceUrl,
      distance,
    };
  }

  return {
    source: 'cvm',
    ticker: typeof doc.ticker === 'string' ? doc.ticker : '',
    period: typeof doc.period === 'string' ? doc.period : '',
    periodEnd: typeof doc.periodEnd === 'string' ? doc.periodEnd : '',
    sourceUrl,
    distance,
  };
}

/**
 * Traduz o par `(nodeName, update)` emitido por `graph.stream()` em um evento SSE tipado.
 */
export function toChatEvent(nodeName: string, update: unknown): ChatEvent | null {
  switch (nodeName) {
    case 'retrieve': {
      const rawDocs = isRecord(update) && Array.isArray(update.documents) ? update.documents : [];
      const documents = rawDocs
        .map((doc) => summarizeDocument(doc))
        .filter((doc): doc is DocumentSummary => doc !== null);
      return { node: 'retrieve', documents };
    }
    case 'grade': {
      const record = isRecord(update) ? update : {};
      const missingAspects = Array.isArray(record.missingAspects)
        ? record.missingAspects.filter((item): item is string => typeof item === 'string')
        : [];
      return {
        node: 'grade',
        sufficient: Boolean(record.sufficient),
        missingAspects,
        iterations: typeof record.iterations === 'number' ? record.iterations : 0,
      };
    }
    case 'webSearch':
      return { node: 'webSearch' };
    case 'answer': {
      const answer =
        isRecord(update) && typeof update.answerText === 'string' ? update.answerText : '';
      return { node: 'answer', answer };
    }
    default:
      return null;
  }
}

export function toErrorEvent(error: unknown): ChatEvent {
  const message = error instanceof Error ? error.message : 'Erro interno ao executar o grafo.';
  return { node: 'error', message };
}

export function formatSseEvent(event: ChatEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}
