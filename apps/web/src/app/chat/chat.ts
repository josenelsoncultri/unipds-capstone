import { Component, computed, inject, signal } from '@angular/core';
import { GraphPanelComponent } from '../graph/graph-panel/graph-panel';
import { ChatStore } from '../state/chat-store';
import { parseAnswer, type ParsedAnswer } from '../state/citation';

@Component({
  selector: 'app-chat',
  imports: [GraphPanelComponent],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class Chat {
  protected readonly store = inject(ChatStore);
  protected readonly draft = signal('');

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
}
