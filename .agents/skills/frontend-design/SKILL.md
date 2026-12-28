---
name: frontend-design
description: Traduz o design system de referência (sample_ui/Consultor_Investimentos.html) em tokens CSS/SCSS e regras visuais de componentes Angular em apps/web. Use ao estilizar ou criar componentes de chat, bolha de mensagem, citação, painel do pipeline, disclaimer regulatório ou botão de envio.
---

# Frontend Design — InvestIA (AI Researcher)

Esta skill traduz a referência visual aprovada em `sample_ui/Consultor_Investimentos.html` em regras concretas de estilo e template para `apps/web`.

- **Escopo**: tokens de cor, tipografia, forma, movimento, layout e padrões visuais de componente.
- **Complementa**: `angular-component` (arquitetura, stores, SSE, regra de HTTP) e `angular-developer` (idiomas do Angular).
- **Estado atual de `apps/web`**: usa SCSS puro (`src/styles.scss`), **sem** Tailwind instalado. Todos os tokens devem ser definidos como CSS custom properties (`--*`) em `:root` dentro de `src/styles.scss`. **Nunca** hardcode valores hexadecimais, `font-family` ou raios fora dessa definição central.

---

## 1. Tokens de Cor

Exponha todos os tokens exatamente com estes valores em `apps/web/src/styles.scss`:

```scss
:root {
  /* Marca e acentos */
  --color-primary: #4cd7f6;
  --color-on-primary: #003640;
  --color-primary-container: #06b6d4;
  --color-on-primary-container: #00424f;
  --color-secondary: #9ddf2e;
  --color-on-secondary: #213600;
  --color-secondary-container: #83c300;
  --color-on-secondary-container: #304b00;
  --color-tertiary: #ffb873;
  --color-on-tertiary: #4b2800;

  /* Acento ciano (fallback web, badges ativos, foco) */
  --color-cyan-accent: #00daf3;
  --color-on-cyan-accent: #00363d;
  --color-cyan-accent-container: #004f58;
  --color-on-cyan-accent-container: #9cf0ff;

  /* Exclusivo do botão de envio */
  --color-lime-send: #98da27;
  --color-on-lime-send: #213600;

  /* Superfícies (hierarquia dark) */
  --color-background: #0b0e14;
  --color-on-background: #e1e2eb;
  --color-surface: #101319;
  --color-surface-container-lowest: #0b0e14;
  --color-surface-container-low: #191c22;
  --color-surface-container: #1d2026;
  --color-surface-container-high: #272a31;
  --color-surface-container-highest: #32353c;
  --color-on-surface: #e1e2eb;
  --color-on-surface-variant: #bcc9cd;
  --color-outline: #869397;
  --color-outline-variant: #3d494c;

  /* Estados semânticos */
  --color-success: #45dfa4;
  --color-on-success: #003825;
  --color-success-container: #005137;
  --color-on-success-container: #68fcbf;
  --color-warning: #f9bd22;
  --color-on-warning: #402d00;
  --color-warning-container: #5c4300;
  --color-on-warning-container: #ffdf9f;
  --color-error: #ffb3b0;
  --color-on-error: #670211;
  --color-error-container: #881d24;
  --color-on-error-container: #ffdad8;
}
```

Regras de uso:
- Separe níveis de elevação com `surface-container-*` + borda `1px solid var(--color-outline-variant)`. Não use `box-shadow` pesado para criar profundidade.
- `::selection` usa `--color-cyan-accent-container` como fundo e `--color-on-cyan-accent-container` como texto.
- `--color-lime-send` e `--color-secondary` são reservados **exclusivamente** ao botão de envio (ver seção 5.5).

---

## 2. Tokens de Tipografia

### Fontes (carregar em `apps/web/src/index.html`)

Inclua as três famílias e o conjunto de ícones usados no protótipo (e defina `lang="pt-BR"` no `<html>`):

- `Mona Sans` (`600; 700`) — `headline` e `title`
- `Commissioner` (`400; 500; 600`) — `body` e `label`
- `Reddit Mono` (`400; 500`) — `mono` (badges, timestamps, datas-base, latências, valores numéricos)
- `Material Symbols Outlined` (`wght,FILL@100..700,0..1`) — ícones inline

```scss
:root {
  --font-headline: 'Mona Sans', sans-serif;
  --font-title: 'Mona Sans', sans-serif;
  --font-body: 'Commissioner', sans-serif;
  --font-label: 'Commissioner', sans-serif;
  --font-mono: 'Reddit Mono', monospace;
}
```

### Escala tipográfica

| Token | Tamanho | Line-height | Letter-spacing | Peso | Uso típico |
| --- | --- | --- | --- | --- | --- |
| `headline-lg` | `28px` | `34px` | `-0.4px` | `700` | Títulos principais de página |
| `headline-md` | `20px` | `26px` | `-0.2px` | `600` | Seções primárias |
| `title-md` | `16px` | `22px` | `0px` | `600` | Nome do app (`InvestIA`), título do painel |
| `title-sm` | `14px` | `20px` | `0px` | `600` | Autor da bolha, título de etapa, título de citação |
| `body-lg` | `15px` | `24px` | `0px` | `400` | Texto principal das mensagens |
| `body-md` | `14px` | `22px` | `0px` | `400` | Input do compositor |
| `body-sm` | `13px` | `19px` | `0px` | `400` | Descrições de etapa, subtítulos, disclaimer, trecho citado |
| `label-lg` | `13px` | `18px` | `0.1px` | `600` | Botões (`Enviar`, `Simular streaming`, link da fonte) |
| `label-md` | `12px` | `16px` | `0.2px` | `500` | Chips de citação, rótulos de metadado |
| `label-sm` | `12px` | `15px` | `0.3px` | `500` | Badges, timestamps, latências, rótulos `mono` |
| `mono-md` | `12px` | `18px` | `0px` | `400` | Datas-base e metadados tabulares no painel de citação |

Regras obrigatórias:
- Aplique `font-variant-numeric: tabular-nums` em **todos** os números financeiros, taxas, percentuais, timestamps, datas-base e latências.
- Aplique `text-wrap: pretty` em parágrafos de resposta e textos de banner/disclaimer.
- Estilize `.material-symbols-outlined` com `width: 1em; height: 1em; line-height: 1; overflow: hidden; white-space: nowrap; vertical-align: middle; box-sizing: content-box`.

---

## 3. Tokens de Forma, Espaçamento e Movimento

```scss
:root {
  /* Border radius */
  --radius-sm: 6px;     /* cantos "cauda" das bolhas e cursor de streaming */
  --radius-default: 8px; /* botões, chips, cards internos, disclaimer, textarea wrapper */
  --radius-md: 12px;    /* cards do pipeline, painel de citação, banner de fallback, compositor */
  --radius-lg: 16px;    /* bolhas de mensagem */
  --radius-xl: 20px;
  --radius-full: 9999px; /* avatares e badges de status */

  /* Espaçamento */
  --space-gutter-xs: 4px;
  --space-gutter-sm: 8px;
  --space-gutter-md: 12px;
  --space-gutter-lg: 16px;
  --space-gutter-xl: 24px;
  --space-section: 32px;
  --space-page-margin: 24px;

  /* Transições e movimento */
  --duration-state-change: 120ms;
  --duration-surface-enter: 220ms;
  --duration-cursor-blink: 900ms;
  --ease-state-change: ease-out;
  --ease-surface-enter: cubic-bezier(0.2, 0, 0, 1);
  --ease-cursor-blink: steps(2, start);
}
```

Regras de movimento:
- Transições de hover/ativo em botões, chips e cards usam `var(--duration-state-change) var(--ease-state-change)`.
- Entrada de superfícies (ex.: painel de citação) usa `var(--duration-surface-enter) var(--ease-surface-enter)`.
- Em `@media (prefers-reduced-motion: reduce)`, desative animações contínuas (ex.: `.typing-cursor` fica estático com `opacity: 1`).

---

## 4. Layout Macro

- Desktop (`>= 1024px`): grid de 2 colunas fixas na viewport (`position: fixed; inset: 0; grid-template-columns: 1fr 340px; grid-template-rows: minmax(0, 1fr); overflow: hidden`).
- Coluna principal (chat): `display: flex; flex-direction: column; min-height: 0; background: var(--color-surface)`.
  - `<header>` (`flex-shrink: 0`): borda inferior `outline-variant`, avatar 36×36px, título `InvestIA` + badge `RAG Financeiro`.
  - `<main>` (`flex: 1; min-height: 0; overflow-y: auto`): scroll independente; conteúdo centralizado com `max-width: 48rem` (`768px`), padding horizontal `--space-page-margin` e vertical `--space-section`, `gap: --space-gutter-xl`.
  - `<footer>` (`flex-shrink: 0`): borda superior `outline-variant`, compositor compacto + disclaimer regulatório.
- Coluna lateral (`<aside>`): `overflow-y: auto; background: var(--color-surface-container-low); border-left: 1px solid var(--color-outline-variant); padding: --space-gutter-xl; gap: --space-gutter-xl`. Em mobile, vira bloco empilhado com `border-top` em vez de `border-left`.

---

## 5. Padrões de Componente Angular

Use componentes standalone, `input()`/`output()` e fluxo de controle nativo (`@if`, `@for`, `@switch`). Todo estado vem dos signals do store.

### 5.1 Bolha de Mensagem

- **Usuário (`role === 'user'`)**:
  - Alinhada à direita (`justify-content: flex-end`), `max-width: 36rem`.
  - Fundo `--color-surface-container-high`, borda `1px solid var(--color-outline-variant)`, texto `--color-on-surface`.
  - Forma: `border-radius: var(--radius-lg) var(--radius-lg) var(--radius-sm) var(--radius-lg)`.
  - Padding: `--space-gutter-md` vertical, `--space-gutter-lg` horizontal.
  - Texto em `body-lg` (`text-wrap: pretty`); timestamp alinhado à direita em `mono` + `label-sm` + `--color-outline` + `tabular-nums`.

- **Assistente (`role === 'assistant'`)**:
  - Alinhada à esquerda com avatar circular `36px × 36px` (`--color-cyan-accent-container`, borda `--color-primary`, ícone `smart_toy`, `flex-shrink: 0`).
  - Container da resposta: fundo `--color-surface-container`, borda `1px solid var(--color-outline-variant)`.
  - Forma: `border-radius: var(--radius-lg) var(--radius-lg) var(--radius-lg) var(--radius-sm)`.
  - Cabeçalho interno: nome `Consultor InvestIA` (`title-sm`, `--color-primary`) à esquerda e metadado (`11:34 • 4 fontes`) ou badge `Digitando...` (ícone `graphic_eq`, `mono`, `--color-primary`) à direita.
  - Cards internos de comparação/alocação (quando aplicável): grid responsivo (`1fr` → `repeat(2, 1fr)` em `>= 640px`), fundo `--color-surface-container-low`, borda `outline-variant`, `--radius-default`, destaque numérico em `mono` + `--color-primary` + `tabular-nums`.
  - **Banner de fallback web** (quando `grade` disparar busca externa): `role="status"`, fundo `--color-cyan-accent-container`, borda `1px solid var(--color-primary)`, texto `--color-on-cyan-accent-container`, `--radius-md`, ícone `travel_explore` (`--color-primary`). Não use cores de erro/aviso para fallback informativo.
  - **Cursor de streaming**: `<span aria-hidden="true" class="typing-cursor">` com `8px × 16px`, fundo `--color-cyan-accent`, `--radius-sm`, animação `cursorBlink var(--duration-cursor-blink) var(--ease-cursor-blink) infinite`.

### 5.2 Citação (Chips + Painel de Detalhe)

- **Lista de chips abaixo da bolha do assistente**:
  - Container com `role="group"` e `aria-label="Citações da resposta"`, `flex-wrap: wrap`, `gap: --space-gutter-sm`.
  - Rótulo inicial `Fontes:` em `mono`, `label-sm`, `--color-outline`.
  - Cada citação é um `<button type="button">` com `[attr.aria-expanded]="isSelected()"`.
  - **Estado padrão**: fundo `--color-surface-container`, texto/ícone/borda `--color-primary`, `--radius-default`, hover `--color-surface-container-high`.
  - **Estado selecionado (painel aberto)**: fundo `--color-primary`, texto/ícone `--color-on-primary`, hover `--color-cyan-accent`.
  - **Foco**: `outline: 2px solid var(--color-cyan-accent)` (em `:focus-visible`).

- **Painel de detalhe no `<aside>`**:
  - Renderizado com `@if (selectedCitation(); as citation)` (ou `hidden`), com `aria-live="polite"`.
  - Superfície `--color-surface-container`, borda `1px solid var(--color-primary)`, `--radius-md`, padding `--space-gutter-lg`.
  - Cabeçalho: rótulo `DOCUMENTO CITADO` (`mono`, `label-sm`, `--color-primary`), título (`title-sm`) e botão fechar `32px × 32px` (`surface-container-high`, borda `outline-variant`, `aria-label="Fechar painel de citação"`).
  - Bloco de metadados interno (`--color-surface-container-low`, borda `outline-variant`, `--radius-default`): **sempre** exibir `Data-base` (`mono-md`, `tabular-nums`) e `Origem`.
  - Trecho citado em `body-sm`, `--color-on-surface-variant`, `text-wrap: pretty`.
  - Ação principal: `<a target="_blank" rel="noopener noreferrer">` em largura total, `--color-cyan-accent-container`, texto `--color-on-cyan-accent-container`, borda `1px solid var(--color-primary)`, ícone `open_in_new`.
  - Clicar novamente no chip ativo fecha o painel (comportamento toggle).

### 5.3 Painel do Pipeline

- Use `<ol aria-label="Etapas do pipeline de raciocínio">` com cards em coluna (`gap: --space-gutter-md`).
- Estrutura de cada card: `--color-surface-container`, `--radius-md`, padding `--space-gutter-lg`, cabeçalho (ícone + nome em `title-sm` + badge pill `--radius-full`), descrição (`body-sm`, `--color-on-surface-variant`) e rodapé com borda superior `1px solid var(--color-outline-variant)` mostrando `Latência` e o valor em `mono`, `label-sm`, `tabular-nums`.

| Estado da etapa | Borda do card | Ícone e cor | Badge (fundo / texto) | Texto da latência |
| --- | --- | --- | --- | --- |
| `pending` (`Pendente`) | `outline-variant` | `schedule` / `outline` | `surface-container-high` / `on-surface-variant` | `—` (`outline`) |
| `running` (`Em execução`) | **`primary`** | `sync` / `primary` | `cyan-accent-container` / `on-cyan-accent-container` | `...` ou `streaming` (`primary`) |
| `completed` (`Concluído`) | `outline-variant` | `check_circle` / `success` | `success-container` / `on-success-container` | valor real ex.: `142 ms` (`on-surface-variant`) |

- Respeite a regra de `angular-component`: não colapse etapas e mantenha visíveis todas as iterações quando o grafo entrar em loop (`retrieve` repetido).

### 5.4 Disclaimer Regulatório

- Posicionado permanentemente no `<footer>` da coluna de chat, logo abaixo do compositor de mensagem, dentro do fluxo do layout.
- Atributo semântico: `role="note"`.
- Estilo: fundo `--color-error-container`, borda `1px solid var(--color-error)`, texto `--color-on-error-container`, `--radius-default`, padding `--space-gutter-xs --space-gutter-sm`, ícone `info` (`--color-error`).
- Prefixo destacado: `Conteúdo informativo:` em `label-md` + `--color-error`.
- **Proibições**: nunca exibir como modal, nunca adicionar botão de fechar/dispensar e nunca esconder durante streaming.

### 5.5 Botão de Envio e Compositor

- Container do compositor: `--color-surface-container-low`, borda `1px solid var(--color-outline-variant)`, `--radius-md`, padding `--space-gutter-xs`. No `:focus-within`, a borda muda para `--color-primary`.
- `<textarea rows="1">`: fundo transparente, sem borda/outline nativo, texto `--color-on-surface`, placeholder `--color-outline`, fonte `body-md`, `resize: none`, com `<label class="sr-only">` associado. `Enter` envia; `Shift+Enter` insere quebra de linha.
- **Botão de envio (`type="submit"`)**:
  - É o **único** elemento verde-limão de toda a aplicação.
  - Fundo `--color-lime-send`, texto/ícone `--color-on-lime-send`, hover `--color-secondary`.
  - `--radius-default`, padding `--space-gutter-xs --space-gutter-md`, tipografia `label-lg`, ícone `arrow_upward`, `flex-shrink: 0`.
  - `:focus-visible`: `outline: 2px solid var(--color-cyan-accent)`.

---

## 6. Checklist antes de concluir um componente

- [ ] Nenhum hex, raio ou família de fonte hardcoded fora de `styles.scss` (`:root`).
- [ ] Valores numéricos, datas, timestamps e latências usam `font-mono` e `tabular-nums`.
- [ ] Botão de envio é o único uso de `--color-lime-send` / `--color-secondary` na tela.
- [ ] Disclaimer permanece visível no `<footer>` com `role="note"`, sem opção de fechar.
- [ ] Citações têm `aria-expanded`, toggle ao clicar e painel com `Data-base` e `Origem`.
- [ ] Etapas do pipeline diferenciam visualmente `pending`, `running` e `completed`.
- [ ] Animações contínuas respeitam `@media (prefers-reduced-motion: reduce)`.
