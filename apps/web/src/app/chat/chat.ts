import { Component, computed, inject, signal } from '@angular/core';
import { GraphPanelComponent } from '../graph/graph-panel/graph-panel';
import { ChatStore } from '../state/chat-store';
import { parseAnswer, type Citation, type ParsedAnswer } from '../state/citation';

@Component({
  selector: 'app-chat',
  imports: [GraphPanelComponent],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class Chat {
  protected readonly store = inject(ChatStore);
  protected readonly draft = signal('');
  protected readonly selectedCitation = signal<Citation | null>(null);

  protected readonly canSend = computed(
    () => this.draft().trim().length > 0 && !this.store.sending(),
  );

  protected onInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement;
    this.draft.set(target.value);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void this.submit();
    }
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void this.submit();
  }

  protected async submit(): Promise<void> {
    const question = this.draft().trim();
    if (!question || this.store.sending()) {
      return;
    }

    this.draft.set('');
    await this.store.send(question);
  }

  protected parse(content: string): ParsedAnswer {
    return parseAnswer(content);
  }

  protected toggleCitation(citation: Citation): void {
    this.selectedCitation.update((current) =>
      current?.url === citation.url ? null : citation,
    );
  }

  protected closeCitation(): void {
    this.selectedCitation.set(null);
  }

  protected isCitationSelected(citation: Citation): boolean {
    return this.selectedCitation()?.url === citation.url;
  }
}
