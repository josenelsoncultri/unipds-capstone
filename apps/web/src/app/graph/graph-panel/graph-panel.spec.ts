import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphStore } from '../../state/graph-store';
import { GraphPanelComponent, formatDuration } from './graph-panel';

describe('formatDuration', () => {
  it('formata milissegundos abaixo de 1s e segundos com vírgula a partir de 1s', () => {
    expect(formatDuration(undefined)).toBe('—');
    expect(formatDuration(142)).toBe('142 ms');
    expect(formatDuration(1250)).toBe('1,3 s');
  });
});

describe('GraphPanelComponent', () => {
  let fixture: ComponentFixture<GraphPanelComponent>;
  let store: GraphStore;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T15:00:00Z'));

    await TestBed.configureTestingModule({
      imports: [GraphPanelComponent],
    }).compileComponents();

    store = TestBed.inject(GraphStore);
    fixture = TestBed.createComponent(GraphPanelComponent);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mostra estado vazio quando não há etapas', () => {
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('ol.timeline')).toBeNull();
    expect(element.textContent).toContain('Envie uma pergunta');
    expect(element.querySelector('.fallback-banner')).toBeNull();
  });

  it('renderiza spinner para etapa running e check com duração formatada para concluída', () => {
    store.start();
    fixture.detectChanges();

    let element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.timeline-spinner')).toHaveLength(1);
    expect(element.querySelectorAll('.timeline-check')).toHaveLength(0);
    expect(element.textContent).toContain('Recuperação');
    expect(element.textContent).toContain('...');

    vi.advanceTimersByTime(142);
    store.recordEvent({ node: 'retrieve', documents: [] });
    fixture.detectChanges();

    element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.timeline-check')).toHaveLength(1);
    expect(element.querySelectorAll('.timeline-spinner')).toHaveLength(1);
    expect(element.textContent).toContain('142 ms');
    expect(element.textContent).toContain('0 documentos recuperados da base.');
    expect(element.textContent).toContain('Avaliação');
  });

  it('exibe banner informativo quando alguma etapa for webSearch', () => {
    store.start();
    store.recordEvent({ node: 'retrieve', documents: [] });
    store.recordEvent({
      node: 'grade',
      sufficient: false,
      missingAspects: ['guidance'],
      iterations: 1,
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const banner = element.querySelector('.fallback-banner');

    expect(banner).not.toBeNull();
    expect(banner?.getAttribute('role')).toBe('status');
    expect(banner?.textContent).toContain('Contexto local insuficiente');
    expect(element.textContent).toContain('Busca na web');
  });

  it('não exibe banner quando o fluxo vai direto para answer', () => {
    store.start();
    store.recordEvent({ node: 'retrieve', documents: [] });
    store.recordEvent({
      node: 'grade',
      sufficient: true,
      missingAspects: [],
      iterations: 1,
    });
    store.recordEvent({ node: 'answer', answer: 'ok' });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.fallback-banner')).toBeNull();
    expect(element.querySelectorAll('.timeline-check')).toHaveLength(3);
    expect(element.querySelectorAll('.timeline-spinner')).toHaveLength(0);
  });
});
