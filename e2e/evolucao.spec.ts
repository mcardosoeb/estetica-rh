import { expect, test, type Page } from '@playwright/test';

/** Evolução da cliente na demonstração: ficha, alertas, sessão com mapa do corpo, fotos e ficha pelo link. */

test.beforeEach(async ({ page, baseURL }) => {
  const r = await page.request.post('/api/demo/reiniciar', { data: { tipo: 'comum' }, headers: { origin: baseURL ?? '' } });
  expect(r.ok()).toBeTruthy();
});

async function cliente(page: Page, inicio: string) {
  const { clientes } = await (await page.request.get('/api/clientes?todas=1')).json() as { clientes: { id: string; nome: string }[] };
  return clientes.find(c => c.nome.startsWith(inicio))!;
}

test('preencher a ficha de saúde e ver o alerta na cliente', async ({ page }) => {
  const c = await cliente(page, 'Juliana');
  await page.goto(`/clientes/${c.id}?aba=saude`);
  await page.getByRole('button', { name: 'Preencher agora' }).click();
  const folha = page.getByRole('dialog');
  // salvar sem responder tudo mostra o que falta
  await folha.getByRole('button', { name: 'Salvar ficha' }).click();
  await expect(folha.getByRole('alert')).toContainText('Falta responder');
  for (const grupo of await folha.locator('.ficha-pergunta .sim-nao').all()) await grupo.getByRole('radio', { name: 'Não' }).click();
  await folha.locator('.ficha-pergunta', { hasText: 'Tomou sol' }).getByRole('radio', { name: 'Sim' }).click();
  await folha.getByRole('radio', { name: /^IV/ }).click();
  await folha.getByRole('button', { name: 'Salvar ficha' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.alerta-item.evitar')).toContainText('Sol ou bronzeado recente');
  await page.getByRole('tab', { name: 'Agenda' }).click();
  await expect(page.locator('.cliente-alertas')).toContainText('Sol ou bronzeado recente');
});

test('registrar a sessão no mapa do corpo e ver a contagem na evolução', async ({ page }) => {
  const c = await cliente(page, 'Juliana');
  await page.goto(`/clientes/${c.id}`);
  await page.locator('.item-historico.st-finalizado').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Registrar sessão' }).click();
  const folha = page.getByRole('dialog');
  await expect(folha.locator('.mapa-corpo')).toBeVisible();
  await folha.getByRole('tab', { name: 'Frente' }).click();
  // a área tem duas formas (uma de cada lado): toca numa delas
  await folha.getByRole('button', { name: /^Axilas/ }).locator('ellipse').first().click();
  await expect(folha.locator('.sessao-area h3', { hasText: 'Axilas' })).toBeVisible();
  await folha.getByLabel('Energia').fill('18 J/cm²');
  await folha.getByRole('radio', { name: '4' }).first().click();
  await folha.getByRole('button', { name: 'Salvar sessão' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto(`/clientes/${c.id}?aba=evolucao`);
  await expect(page.locator('.lista-areas')).toContainText('Axilas');
  await expect(page.locator('.tempo-cliente')).toContainText('18 J/cm²');
});

test('comparar antes e depois com a linha que desliza', async ({ page }) => {
  const c = await cliente(page, 'Luana');
  await page.goto(`/clientes/${c.id}?aba=fotos`);
  await page.getByRole('button', { name: 'Comparar antes e depois' }).click();
  const linha = page.getByRole('slider', { name: 'Linha entre antes e depois' });
  await expect(linha).toBeVisible();
  await linha.fill('20');
  await expect(page.getByRole('dialog')).toContainText('depois');
});

test('a cliente preenche a ficha sozinha pelo link e aparece para conferir', async ({ page, baseURL }) => {
  const c = await cliente(page, 'Mariana');
  const r = await page.request.post('/api/evolucao', { data: { acao: 'convite', clienteId: c.id }, headers: { origin: baseURL ?? '' } });
  const { token } = await r.json() as { token: string };
  await page.goto(`/ficha/demo/${token}`);
  await expect(page.getByRole('heading', { name: 'Ficha de saúde' })).toBeVisible();
  for (const grupo of await page.locator('.ficha-pergunta .sim-nao').all()) await grupo.getByRole('radio', { name: 'Não' }).click();
  await page.getByRole('button', { name: 'Enviar ficha' }).click();
  await expect(page.getByRole('heading', { name: /Ficha enviada/ })).toBeVisible();
  // o link não vale de novo
  await page.goto(`/ficha/demo/${token}`);
  await expect(page.locator('.pub-erro')).toContainText('já foi enviada');
  await page.goto(`/clientes/${c.id}`);
  await expect(page.locator('.cliente-alertas')).toContainText('falta conferir');
});
