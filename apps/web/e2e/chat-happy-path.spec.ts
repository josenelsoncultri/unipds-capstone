import { expect, test } from '@playwright/test';

const DISCLAIMER_TEXT =
  'Este assistente apresenta informações públicas, não recomendação de investimento.';
const QUESTION = 'Qual foi a receita líquida da Vale no 3T25?';
const CVM_ZIP_URL =
  'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/ITR/DADOS/itr_cia_aberta_2025.zip';

test('happy path: streaming da resposta da Vale 3T25, citação e pipeline em 3 etapas sem busca web', async ({
  page,
}) => {
  await page.goto('/');

  // Disclaimer fixo sempre visível e sem botão de fechar
  const disclaimerBanner = page.locator('.disclaimer-banner');
  await expect(disclaimerBanner).toBeVisible();
  await expect(disclaimerBanner).toContainText(DISCLAIMER_TEXT);
  await expect(disclaimerBanner.locator('button')).toHaveCount(0);

  // Envia a pergunta
  const input = page.locator('textarea#chat-input');
  await input.fill(QUESTION);
  await page.locator('button.chat__send').click();

  // Confirma a pergunta do usuário na lista
  await expect(page.locator('.message--user')).toContainText(QUESTION);

  // Espera a resposta completa em streaming conter o valor esperado
  const assistantBubble = page.locator('.message--assistant .message-bubble--assistant');
  await expect(assistantBubble).toContainText('R$ 56,7 bilhões', { timeout: 30_000 });
  await expect(assistantBubble.locator('.assistant-status')).toHaveCount(0, { timeout: 30_000 });
  await expect(assistantBubble.locator('.typing-cursor')).toHaveCount(0);

  // Disclaimer continua visível após o streaming
  await expect(disclaimerBanner).toBeVisible();

  // Clica na citação e confirma data-base, origem e link pro ZIP da CVM
  const citationChip = assistantBubble.locator('.citation-chip').first();
  await expect(citationChip).toBeVisible();
  await citationChip.click();
  await expect(citationChip).toHaveAttribute('aria-expanded', 'true');

  const citationPanel = page.locator('.citation-panel');
  await expect(citationPanel).toBeVisible();
  await expect(citationPanel).toContainText('2025-09-30');
  await expect(citationPanel).toContainText('Base local (CVM)');

  const sourceLink = citationPanel.locator('.citation-panel-link');
  await expect(sourceLink).toHaveAttribute('href', CVM_ZIP_URL);
  await expect(sourceLink).toHaveAttribute('target', '_blank');

  // Confirma que o painel do grafo terminou em 3 etapas, sem passar por busca web
  const timelineItems = page.locator('ol[aria-label="Etapas do pipeline de raciocínio"] > li');
  await expect(timelineItems).toHaveCount(3);

  const stepTitles = await timelineItems.locator('.step-title').allTextContents();
  expect(stepTitles).toEqual(['Recuperação', 'Avaliação', 'Resposta']);

  for (let i = 0; i < 3; i++) {
    await expect(timelineItems.nth(i).locator('.step-badge')).toHaveText('Concluído');
  }

  await expect(page.locator('.fallback-banner')).toHaveCount(0);
  await expect(page.locator('app-graph-panel')).not.toContainText(/Busca na web|Search/i);
});
