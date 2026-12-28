import { Component, computed, inject } from '@angular/core';
import { GraphStore, type GraphNodeName, type GraphStep } from '../../state/graph-store';

export const STEP_LABELS: Record<GraphNodeName, string> = {
  retrieve: 'Recuperação',
  grade: 'Avaliação',
  webSearch: 'Busca na web',
  answer: 'Resposta',
};

export function formatDuration(durationMs?: number): string {
  if (durationMs === undefined) {
    return '—';
  }

  if (durationMs >= 1000) {
    const seconds = (durationMs / 1000).toFixed(1).replace('.', ',');
    return `${seconds} s`;
  }

  return `${Math.round(durationMs)} ms`;
}

export function describeStep(step: GraphStep): string {
  switch (step.node) {
    case 'retrieve': {
      if (step.status === 'done' && step.event?.node === 'retrieve') {
        const count = step.event.documents.length;
        return count === 1
          ? '1 documento recuperado da base.'
          : `${count} documentos recuperados da base.`;
      }
      return 'Consultando documentos locais e índices financeiros.';
    }
    case 'grade': {
      if (step.status === 'done' && step.event?.node === 'grade') {
        return step.event.sufficient
          ? 'Contexto suficiente para responder à pergunta.'
          : 'Contexto local avaliado como insuficiente.';
      }
      return 'Avaliando se o contexto recuperado cobre a pergunta.';
    }
    case 'webSearch':
      return step.status === 'done'
        ? 'Fontes externas coletadas para nova recuperação.'
        : 'Buscando fontes externas para complementar o contexto.';
    case 'answer':
      return step.status === 'done'
        ? 'Resposta final fundamentada com fontes.'
        : 'Redigindo resposta fundamentada com citações.';
  }
}

@Component({
  selector: 'app-graph-panel',
  imports: [],
  templateUrl: './graph-panel.html',
  styleUrl: './graph-panel.scss',
})
export class GraphPanelComponent {
  protected readonly store = inject(GraphStore);

  protected readonly hasWebSearch = computed(() =>
    this.store.steps().some((step) => step.node === 'webSearch'),
  );

  protected labelFor(node: GraphNodeName): string {
    return STEP_LABELS[node];
  }

  protected descriptionFor(step: GraphStep): string {
    return describeStep(step);
  }

  protected durationFor(step: GraphStep): string {
    if (step.status === 'running') {
      return '...';
    }
    return formatDuration(step.durationMs);
  }
}
