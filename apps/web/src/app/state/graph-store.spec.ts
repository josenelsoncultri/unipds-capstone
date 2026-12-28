import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatStreamEvent } from '../api/chat.service';
import { GraphStore, MAX_ITERATIONS, predictNextNode } from './graph-store';

describe('predictNextNode', () => {
  it('prevê grade depois de retrieve', () => {
    expect(predictNextNode({ node: 'retrieve', documents: [] }, 0)).toBe('grade');
  });

  it('prevê retrieve depois de webSearch', () => {
    expect(predictNextNode({ node: 'webSearch' }, 1)).toBe('retrieve');
  });

  it('prevê answer depois de grade quando sufficient é verdadeiro', () => {
    expect(
      predictNextNode({ node: 'grade', sufficient: true, missingAspects: [], iterations: 1 }, 1),
    ).toBe('answer');
  });

  it('prevê webSearch depois de grade quando sufficient é falso e abaixo do limite', () => {
    expect(
      predictNextNode(
        { node: 'grade', sufficient: false, missingAspects: ['guidance'], iterations: 1 },
        MAX_ITERATIONS - 1,
      ),
    ).toBe('webSearch');
  });

  it('prevê answer depois de grade quando sufficient é falso mas atingiu MAX_ITERATIONS', () => {
    expect(
      predictNextNode(
        { node: 'grade', sufficient: false, missingAspects: ['guidance'], iterations: 1 },
        MAX_ITERATIONS,
      ),
    ).toBe('answer');
  });

  it('retorna null depois de answer', () => {
    expect(predictNextNode({ node: 'answer', answer: 'ok' }, 1)).toBeNull();
  });
});

describe('GraphStore', () => {
  let store: GraphStore;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T15:00:00Z'));
    TestBed.configureTestingModule({});
    store = TestBed.inject(GraphStore);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('inicia vazio e prepara retrieve como running ao chamar start', () => {
    expect(store.steps()).toEqual([]);
    expect(store.activeNode()).toBeNull();

    store.start();

    expect(store.steps()).toEqual([
      { node: 'retrieve', status: 'running', startedAt: Date.now() },
    ]);
    expect(store.activeNode()).toBe('retrieve');
    expect(store.iterations()).toBe(0);
  });

  it('marca retrieve como concluído com duração e prevê grade, depois answer quando sufficient é true', () => {
    store.start();

    vi.advanceTimersByTime(120);
    const retrieveEvent: ChatStreamEvent = { node: 'retrieve', documents: [] };
    store.recordEvent(retrieveEvent);
    expect(store.steps()).toMatchObject([
      { node: 'retrieve', status: 'done', durationMs: 120, event: retrieveEvent },
      { node: 'grade', status: 'running' },
    ]);

    vi.advanceTimersByTime(250);
    const gradeEvent: ChatStreamEvent = {
      node: 'grade',
      sufficient: true,
      missingAspects: [],
      iterations: 1,
    };
    store.recordEvent(gradeEvent);
    expect(store.steps()).toMatchObject([
      { node: 'retrieve', status: 'done', durationMs: 120, event: retrieveEvent },
      { node: 'grade', status: 'done', durationMs: 250, event: gradeEvent },
      { node: 'answer', status: 'running' },
    ]);

    vi.advanceTimersByTime(400);
    const answerEvent: ChatStreamEvent = { node: 'answer', answer: 'Resposta final' };
    store.recordEvent(answerEvent);
    expect(store.steps()).toMatchObject([
      { node: 'retrieve', status: 'done', durationMs: 120, event: retrieveEvent },
      { node: 'grade', status: 'done', durationMs: 250, event: gradeEvent },
      { node: 'answer', status: 'done', durationMs: 400, event: answerEvent },
    ]);
    expect(store.activeNode()).toBeNull();
  });

  it('mantém o loop webSearch -> retrieve quando sufficient é false e vai direto para answer ao atingir MAX_ITERATIONS', () => {
    store.start();

    store.recordEvent({ node: 'retrieve', documents: [] });
    store.recordEvent({
      node: 'grade',
      sufficient: false,
      missingAspects: ['motivo da queda'],
      iterations: 1,
    });

    expect(store.iterations()).toBe(1);
    expect(store.activeNode()).toBe('webSearch');

    store.recordEvent({ node: 'webSearch' });
    expect(store.activeNode()).toBe('retrieve');

    store.recordEvent({ node: 'retrieve', documents: [] });
    expect(store.activeNode()).toBe('grade');

    store.recordEvent({
      node: 'grade',
      sufficient: false,
      missingAspects: ['ainda faltando'],
      iterations: 1,
    });

    expect(store.iterations()).toBe(MAX_ITERATIONS);
    expect(store.activeNode()).toBe('answer');
    expect(store.steps().map((s) => `${s.node}:${s.status}`)).toEqual([
      'retrieve:done',
      'grade:done',
      'webSearch:done',
      'retrieve:done',
      'grade:done',
      'answer:running',
    ]);
  });

  it('limpa etapas e iterações ao chamar reset', () => {
    store.start();
    store.recordEvent({ node: 'retrieve', documents: [] });
    store.recordEvent({
      node: 'grade',
      sufficient: false,
      missingAspects: ['x'],
      iterations: 1,
    });

    store.reset();

    expect(store.steps()).toEqual([]);
    expect(store.iterations()).toBe(0);
    expect(store.currentStep()).toBeNull();
  });
});
