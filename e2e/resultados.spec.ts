import { expect, test } from '@playwright/test';

/**
 * Resultados (só no computador) e dados (planilhas e cópia de segurança).
 * Rodam na demonstração, que recomeça antes de cada teste.
 */

test.beforeEach(async ({ page, baseURL }) => {
  const r = await page.request.post('/api/demo/reiniciar', { data: { tipo: 'comum' }, headers: { origin: baseURL ?? '' } });
  expect(r.ok()).toBeTruthy();
});

test('Resultados só aparece no menu do computador', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.locator('.tl')).toBeVisible();
  const link = page.getByRole('link', { name: 'Resultados' });
  if (info.project.name === 'computador') await expect(link).toBeVisible();
  else await expect(link).toBeHidden();
});

test('Resultados do mês: números, gráfico com tabela e dica, sem despesas', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador', 'Resultados é tela de computador');
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(e.message));
  page.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });

  await page.goto('/');
  await page.getByRole('link', { name: 'Resultados' }).click();
  await expect(page).toHaveURL(/\/resultados$/);
  const kpis = page.locator('.kpis');
  await expect(kpis.getByText('Recebido', { exact: true })).toBeVisible();
  await expect(kpis.getByText('Ganho por hora', { exact: true })).toBeVisible();
  await expect(page.getByText(/despesa|lucro/i)).toHaveCount(0);

  // cada gráfico tem um título que responde a uma pergunta e a mesma informação em tabela
  const ganho = page.locator('.figura').first();
  await expect(ganho.locator('.figura-titulo')).toContainText(/por hora|hora/);
  await expect(ganho.locator('.barra-linha').first()).toBeVisible();
  await ganho.locator('.barra-linha').first().focus();
  await expect(page.locator('.dica')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.dica')).toHaveCount(0);
  await ganho.getByRole('button', { name: 'Ver em tabela' }).click();
  await expect(ganho.locator('table')).toBeVisible();
  await ganho.getByRole('button', { name: 'Ver gráfico' }).click();
  await expect(ganho.locator('.barra-linha').first()).toBeVisible();

  // semana e período trocam o rótulo; o mês anterior não fica no futuro
  await page.getByRole('group', { name: 'Período' }).getByRole('button', { name: 'Semana' }).click();
  await expect(page.locator('.res-periodo')).toContainText(/\d+ a \d+ de|de \w+ a/);
  await page.getByRole('button', { name: 'Semana anterior' }).click();
  await expect(page.getByRole('button', { name: 'Próxima semana' })).toBeEnabled();

  // sem rolagem para o lado nem numa janela estreita de computador
  for (const largura of [1440, 1024]) {
    await page.setViewportSize({ width: largura, height: 900 });
    const [rolagem, janela] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(rolagem, `rolagem para o lado em ${largura}px`).toBeLessThanOrEqual(janela);
  }
  expect(erros).toEqual([]);
});

test('Ajustes baixa as planilhas e a cópia de segurança', async ({ page }, info) => {
  await page.goto('/ajustes');
  const dados = page.locator('#dados');
  await expect(dados.getByRole('link', { name: 'Atendimentos' })).toBeVisible();
  if (info.project.name === 'computador') {
    const [arquivo] = await Promise.all([page.waitForEvent('download'), dados.getByRole('link', { name: 'Clientes' }).click()]);
    expect(arquivo.suggestedFilename()).toMatch(/^rafaela-holsbach-demonstracao-clientes-\d{4}-\d{2}-\d{2}\.csv$/);
  }

  const planilha = await page.request.get('/api/dados/exportar?tipo=atendimentos');
  expect(planilha.ok()).toBeTruthy();
  expect(planilha.headers()['content-type']).toContain('text/csv');
  const texto = (await planilha.body()).toString('utf8');
  expect(texto.startsWith('\uFEFF')).toBe(true);
  expect(texto.split('\r\n')[0]).toContain('Cliente');

  const copia = await page.request.get('/api/dados/copia');
  expect(copia.ok()).toBeTruthy();
  expect((await copia.body()).subarray(0, 15).toString('latin1')).toBe('SQLite format 3');
  // restaurar só existe nos dados reais
  await expect(dados.getByText('Restaurar uma cópia só existe nos dados reais.')).toBeVisible();
});
