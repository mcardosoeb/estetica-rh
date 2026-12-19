import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Testes de interface na demonstração. Cada teste recomeça a demonstração,
 * então a ordem não importa e nada fica de um teste para o outro.
 */

async function recomecar(page: Page, baseURL: string | undefined) {
  const r = await page.request.post('/api/demo/reiniciar', { data: { tipo: 'comum' }, headers: { origin: baseURL ?? '' } });
  expect(r.ok()).toBeTruthy();
}

async function abrirHoje(page: Page) {
  await page.goto('/');
  await expect(page.locator('.tl')).toBeVisible();
}

test.beforeEach(async ({ page, baseURL }) => {
  await recomecar(page, baseURL);
});

test('marcar para uma cliente que já existe em até 6 toques e menos de 15 segundos', async ({ page }) => {
  // dia com espaço de pelo menos 1 hora, como quando a cliente pergunta "tem horário quinta?"
  const horarios = await (await page.request.get('/api/horarios?dias=8')).json() as { dias: { data: string; rotulo: string; livres: [number, number][] }[] };
  const alvo = horarios.dias.slice(1).find(d => d.livres.some(([s, e]) => e - s >= 60));
  expect(alvo, 'a demonstração precisa ter um dia com espaço').toBeTruthy();

  await abrirHoje(page);
  let toques = 0;
  const tocar = async (l: Locator) => {
    await l.click();
    toques++;
  };
  const inicio = Date.now();
  await tocar(page.locator('nav .marcar'));
  const folha = page.getByRole('dialog');
  const cliente = folha.locator('.lista-escolha .escolha').first();
  const nome = (await cliente.locator('.escolha-titulo').textContent())!.split(' ')[0];
  await tocar(cliente);
  const comoSempre = folha.locator('.escolha.habitual');
  await tocar((await comoSempre.count()) ? comoSempre : folha.locator('.proc-principal').first());
  await tocar(folha.locator('.chips-dias .chip', { hasText: alvo!.rotulo }));
  await tocar(folha.locator('.horarios .horario').first());
  await tocar(folha.getByRole('button', { name: /^Marcar( mesmo assim)?$/ }));
  await expect(page.locator('.aviso')).toContainText(`Marcado: ${nome}`);
  expect(toques).toBeLessThanOrEqual(6);
  expect(Date.now() - inicio).toBeLessThan(15_000);

  // e dá para desfazer na hora
  await page.locator('.aviso').getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.locator('.aviso')).toContainText('Desfeito');
});

test('Copiar horários monta a mensagem para a cliente', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'permissão de área de transferência só no Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await abrirHoje(page);
  await page.locator('nav .marcar').click();
  const folha = page.getByRole('dialog');
  await folha.getByRole('button', { name: 'Só procurar horário' }).click();
  await folha.locator('.proc-principal').first().click();
  const texto = folha.locator('.copiar-texto');
  await expect(texto).toHaveText(/^Tenho .+ às \d{1,2}h(\d{2})?.*(Qual fica melhor\?|Pode ser\?)$/);
  await folha.getByRole('button', { name: 'Copiar horários' }).click();
  await expect(folha.getByRole('button', { name: 'Copiado' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await texto.textContent());
});

test('finalizar com Pix em dois toques, com Desfazer', async ({ page }) => {
  await abrirHoje(page);
  const doca = page.locator('.doca');
  const nome = (await doca.locator('.doca-nome').first().textContent())!.split(' ')[0];
  await doca.getByRole('button', { name: 'Finalizar' }).click();
  const folha = page.getByRole('dialog');
  await folha.getByRole('button', { name: 'Pix', exact: true }).click();
  await expect(page.locator('.aviso')).toContainText(`${nome} finalizada`);
  await expect(page.locator('.aviso')).toContainText('Pix');
  await page.locator('.aviso').getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.locator('.aviso')).toContainText('Desfeito');
  await expect(doca.getByRole('button', { name: 'Finalizar' })).toBeVisible();
});

test('marcar num espaço livre da linha do tempo', async ({ page }) => {
  await abrirHoje(page);
  await page.locator('.tl .livre').first().click();
  const folha = page.getByRole('dialog');
  await folha.locator('.lista-escolha .escolha').first().click();
  await folha.locator('.proc-principal').first().click();
  await expect(folha.locator('dl.confirmar')).toContainText('Hoje');
  await folha.getByRole('button', { name: /^Marcar( mesmo assim)?$/ }).click();
  await expect(page.locator('.aviso')).toContainText('Marcado:');
});

test('pendentes: receber um pagamento antigo e finalizar o que ficou para trás', async ({ page }) => {
  await abrirHoje(page);
  await page.locator('.pendentes-btn').click();
  const folha = page.getByRole('dialog');
  const aReceber = folha.locator('.pendente').filter({ has: page.locator('.pendente-valor') }).first();
  const nome = (await aReceber.locator('.pendente-nome').textContent())!.split(' ')[0];
  await aReceber.getByRole('button', { name: 'Pix' }).click();
  await expect(page.locator('.aviso')).toContainText(`de ${nome} recebido`);
  const esquecido = folha.locator('.pendente').filter({ has: page.getByRole('button', { name: 'Finalizar' }) }).first();
  if (await esquecido.count()) {
    const quem = (await esquecido.locator('.pendente-nome').textContent())!.split(' ')[0];
    await esquecido.getByRole('button', { name: 'Finalizar' }).click();
    await expect(folha).toContainText('Não foi iniciado');
    await folha.getByRole('button', { name: 'Dinheiro', exact: true }).click();
    await expect(page.locator('.aviso')).toContainText(`${quem} finalizada`);
  }
});

const TELAS = ['/', '/agenda', '/clientes', '/ajustes', '/ajustes/procedimentos'];

test('as telas abrem sem erros, sem rolagem para o lado e com alvos de toque grandes', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(e.message));
  page.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });
  for (const url of TELAS) {
    await page.goto(url);
    await expect(page.locator('.estado-tela[role="status"]')).toHaveCount(0, { timeout: 10_000 });
    const largura = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(largura[0], `rolagem para o lado em ${url}`).toBeLessThanOrEqual(largura[1]);
    const pequenos = await page.evaluate(() => {
      const alvos = document.querySelectorAll<HTMLElement>('.aba, .marcar, .btn-primario, .btn-secundario, .chip, .icon-btn, .escolha, .pagamento, .pendentes-btn, .livre, .doca-livre');
      return [...alvos]
        .filter(el => el.offsetParent !== null)
        .map(el => ({ texto: el.textContent?.trim().slice(0, 30), altura: el.getBoundingClientRect().height }))
        .filter(x => x.altura < 44);
    });
    expect(pequenos, `alvos menores que 44 px em ${url}`).toEqual([]);
  }
  expect(erros).toEqual([]);
});

test('sem internet, mostra a última agenda salva e avisa', async ({ page }) => {
  await abrirHoje(page);
  const primeiro = await page.locator('.tl .ev.atend .ev-nome').first().textContent();
  await page.route('**/api/**', r => r.abort('internetdisconnected'));
  await page.reload();
  await expect(page.locator('.sem-internet').first()).toContainText('Sem internet');
  await expect(page.locator('.tl .ev.atend .ev-nome').first()).toHaveText(primeiro!);
});

test('a semana não espreme sete colunas', async ({ page }) => {
  await page.goto('/agenda');
  await page.getByRole('button', { name: 'Semana' }).click();
  const dias = page.locator('.semana-dia');
  await expect(dias).toHaveCount(7);
  const larguras = await dias.evaluateAll(els => els.map(el => el.getBoundingClientRect().width));
  for (const w of larguras) expect(w).toBeGreaterThanOrEqual(280);
  await page.getByRole('button', { name: 'Dia' }).click();
});
