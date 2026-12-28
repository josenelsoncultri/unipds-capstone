import { Injectable, computed, signal } from '@angular/core';
import type { ChatStreamEvent } from '../api/chat.service';

export type GraphNodeName = ChatStreamEvent['node'];
export type GraphStepStatus = 'running' | 'done';

export interface GraphStep {
  node: GraphNodeName;
  status: GraphStepStatus;
  startedAt?: number;
  durationMs?: number;
  event?: ChatStreamEvent;
}

/**
 * Espelha `MAX_ITERATIONS` de `packages/agent/src/graph.ts`.
 * Não importamos `@hero/agent` aqui porque ele carrega LangGraph, Vertex AI e Postgres,
 * dependências de servidor que não pertencem ao bundle do navegador.
 */
export const MAX_ITERATIONS = 2;

/**
 * Prevê o próximo nó do grafo a partir do evento concluído e do total acumulado de iterações.
 */
export function predictNextNode(event: ChatStreamEvent, iterations: number): GraphNodeName | null {
  switch (event.node) {
    case 'retrieve':
      return 'grade';
    case 'webSearch':
      return 'retrieve';
    case 'grade':
      if (event.sufficient) return 'answer';
      if (iterations >= MAX_ITERATIONS) return 'answer';
      return 'webSearch';
    case 'answer':
      return null;
  }
}

@Injectable({ providedIn: 'root' })
export class GraphStore {
  private readonly _steps = signal<GraphStep[]>([]);
  private readonly _iterations = signal(0);

  readonly steps = this._steps.asReadonly();
  readonly iterations = this._iterations.asReadonly();
  readonly currentStep = computed(() => this._steps().at(-1) ?? null);
  readonly activeNode = computed(() => {
    const last = this._steps().at(-1);
    return last?.status === 'running' ? last.node : null;
  });

  start(): void {
    this._iterations.set(0);
    this._steps.set([{ node: 'retrieve', status: 'running', startedAt: Date.now() }]);
  }

  reset(): void {
    this._iterations.set(0);
    this._steps.set([]);
  }

  recordEvent(event: ChatStreamEvent): void {
    const now = Date.now();
    const nextIterations =
      event.node === 'grade' ? this._iterations() + event.iterations : this._iterations();

    if (event.node === 'grade') {
      this._iterations.set(nextIterations);
    }

    const nextNode = predictNextNode(event, nextIterations);

    this._steps.update((current) => {
      const updated = [...current];
      const lastIndex = updated.length - 1;
      const previousStartedAt = lastIndex >= 0 ? updated[lastIndex].startedAt : undefined;
      const completedStep: GraphStep = {
        node: event.node,
        status: 'done',
        startedAt: previousStartedAt,
        durationMs:
          previousStartedAt !== undefined ? Math.max(0, now - previousStartedAt) : undefined,
        event,
      };

      if (lastIndex >= 0) {
        updated[lastIndex] = completedStep;
      } else {
        updated.push(completedStep);
      }

      if (nextNode !== null) {
        updated.push({ node: nextNode, status: 'running', startedAt: now });
      }

      return updated;
    });
  }
}
