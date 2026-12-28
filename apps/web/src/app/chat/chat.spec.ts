import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ChatStore, type ChatMessage } from '../state/chat-store';
import { Chat } from './chat';

describe('Chat', () => {
  const createStoreStub = (messages: ChatMessage[] = [], sending = false) => {
    const messagesSignal = signal<ChatMessage[]>(messages);
    const sendingSignal = signal(sending);
    const send = vi.fn<(question: string) => Promise<void>>(async () => {});
    return {
      messages: messagesSignal.asReadonly(),
      sending: sendingSignal.asReadonly(),
      send,
      messagesSignal,
      sendingSignal,
    };
  };

  it('should create the chat shell', async () => {
    await TestBed.configureTestingModule({
      imports: [Chat],
      providers: [{ provide: ChatStore, useValue: createStoreStub() }],
    }).compileComponents();

    const fixture = TestBed.createComponent(Chat);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders header wordmark, disclaimer, empty messages area, and composer', async () => {
    await TestBed.configureTestingModule({
      imports: [Chat],
      providers: [{ provide: ChatStore, useValue: createStoreStub() }],
    }).compileComponents();

    const fixture = TestBed.createComponent(Chat);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('header h1')?.textContent?.trim()).toBe('InvestIA');
    expect(compiled.querySelector('.chat-footer [role="note"]')?.textContent).toContain(
      'Conteúdo informativo:',
    );
    expect(compiled.querySelector('main[aria-label="Mensagens da conversa"]')).toBeTruthy();
    expect(compiled.querySelector('textarea#chat-input')).toBeTruthy();
    expect(compiled.querySelector('button[type="submit"]')?.textContent).toContain('Enviar');
    expect((compiled.querySelector('.chat__send') as HTMLButtonElement).disabled).toBe(true);
  });

  it('renderiza faixa de disclaimer fixa entre o header e a lista de mensagens sem botão de fechar', async () => {
    const storeStub = createStoreStub();
    await TestBed.configureTestingModule({
      imports: [Chat],
      providers: [{ provide: ChatStore, useValue: storeStub }],
    }).compileComponents();

    const fixture = TestBed.createComponent(Chat);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const header = compiled.querySelector('header.chat-header');
    const banner = compiled.querySelector('.disclaimer-banner');
    const main = compiled.querySelector('main.chat-messages');

    expect(banner).toBeTruthy();
    expect(header?.nextElementSibling).toBe(banner);
    expect(banner?.nextElementSibling).toBe(main);
    expect(banner?.textContent?.trim()).toContain(
      'Este assistente apresenta informações públicas, não recomendação de investimento.',
    );
    expect(banner?.querySelector('button')).toBeNull();

    // Permanece visível durante streaming
    storeStub.messagesSignal.set([
      { id: 'msg-1', role: 'assistant', content: 'Analisando...', status: 'streaming' },
    ]);
    storeStub.sendingSignal.set(true);
    fixture.detectChanges();
    expect(compiled.querySelector('.disclaimer-banner')?.textContent?.trim()).toContain(
      'Este assistente apresenta informações públicas, não recomendação de investimento.',
    );
  });

  it('envia com Enter, não envia com Shift+Enter e desabilita botão enquanto enviando', async () => {
    const storeStub = createStoreStub();
    await TestBed.configureTestingModule({
      imports: [Chat],
      providers: [{ provide: ChatStore, useValue: storeStub }],
    }).compileComponents();

    const fixture = TestBed.createComponent(Chat);
    fixture.detectChanges();

    const textarea = fixture.nativeElement.querySelector(
      'textarea#chat-input',
    ) as HTMLTextAreaElement;
    const button = fixture.nativeElement.querySelector('.chat__send') as HTMLButtonElement;

    textarea.value = 'Qual o lucro da PETR4?';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(button.disabled).toBe(false);

    // Shift+Enter não envia
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    expect(storeStub.send).not.toHaveBeenCalled();

    // Enter envia e limpa o draft
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false }));
    fixture.detectChanges();
    expect(storeStub.send).toHaveBeenCalledWith('Qual o lucro da PETR4?');
    expect(textarea.value).toBe('');

    // Enquanto sending() for true, botão permanece desabilitado mesmo com texto
    textarea.value = 'Outra pergunta';
    textarea.dispatchEvent(new Event('input'));
    storeStub.sendingSignal.set(true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
  });

  it('renderiza mensagens do usuário e do assistente com parseAnswer e lista de citações', async () => {
    const storeStub = createStoreStub([
      { id: 'msg-1', role: 'user', content: 'Receita PETR4', status: 'done' },
      {
        id: 'msg-2',
        role: 'assistant',
        content: [
          'A receita líquida cresceu no período.',
          '',
          'Fontes:',
          '- PETR4 · 2024Q4 (data-base 2024-12-31) — https://dados.cvm.gov.br/petr4',
        ].join('\n'),
        status: 'done',
      },
    ]);

    await TestBed.configureTestingModule({
      imports: [Chat],
      providers: [{ provide: ChatStore, useValue: storeStub }],
    }).compileComponents();

    const fixture = TestBed.createComponent(Chat);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.chat__messages .message--user')?.textContent).toContain(
      'Receita PETR4',
    );
    expect(
      compiled.querySelector('.chat__messages .message--assistant .message-text')?.textContent,
    ).toContain('A receita líquida cresceu no período.');

    const chip = compiled.querySelector('.citation-chip') as HTMLButtonElement;
    expect(chip).toBeTruthy();
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    chip.click();
    fixture.detectChanges();

    expect(chip.getAttribute('aria-expanded')).toBe('true');
    const panel = compiled.querySelector('.citation-panel') as HTMLElement;
    expect(panel).toBeTruthy();
    expect(panel.textContent).toContain('Base local (CVM)');
    expect(panel.textContent).toContain('2024Q4 (data-base 2024-12-31)');

    const link = panel.querySelector('.citation-panel-link') as HTMLAnchorElement;
    expect(link).toBeTruthy();
    expect(link.href).toBe('https://dados.cvm.gov.br/petr4');

    // Toggle fecha ao clicar novamente
    chip.click();
    fixture.detectChanges();
    expect(compiled.querySelector('.citation-panel')).toBeNull();
  });
});
