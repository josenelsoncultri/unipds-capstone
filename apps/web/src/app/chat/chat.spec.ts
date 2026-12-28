import { TestBed } from '@angular/core/testing';
import { Chat } from './chat';

describe('Chat', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Chat],
    }).compileComponents();
  });

  it('should create the chat shell', () => {
    const fixture = TestBed.createComponent(Chat);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders header wordmark, disclaimer, empty messages area, and composer', () => {
    const fixture = TestBed.createComponent(Chat);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('header h1')?.textContent?.trim()).toBe('InvestIA');
    expect(compiled.querySelector('[role="note"]')?.textContent).toContain('Conteúdo informativo:');
    expect(compiled.querySelector('main[aria-label="Mensagens da conversa"]')).toBeTruthy();
    expect(compiled.querySelector('textarea#chat-input')).toBeTruthy();
    expect(compiled.querySelector('button[type="submit"]')?.textContent).toContain('Enviar');
  });
});
