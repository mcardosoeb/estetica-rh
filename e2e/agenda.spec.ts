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
  // o de sempre já vem marcado; tocar num procedimento só marca (seguir é no botão de baixo)
  await expect(folha.locator('.proc-principal').first()).toBeVisible();
  if (!(await folha.locator('.escolha.habitual.marcado').count())) await tocar(folha.locator('.proc-principal').first());
  await tocar(folha.getByRole('button', { name: /^Seguir com / }));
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
  await folha.getByRole('button', { name: /^Seguir com / }).click();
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
  await expect(folha.locator('.proc-principal').first()).toBeVisible();
  if (!(await folha.locator('.escolha.habitual.marcado').count())) await folha.locator('.proc-principal').first().click();
  await folha.getByRole('button', { name: /^Seguir com / }).click();
  await expect(folha.locator('dl.confirmar')).toContainText('Hoje');
  await folha.getByRole('button', { name: /^Marcar( mesmo assim)?$/ }).click();
  await expect(page.locator('.aviso')).toContainText('Marcado:');
});

test('pendentes: receber um pagamento antigo e finalizar o que ficou para trás', async ({ page }) => {
  await abrirHoje(page);
  // pendentes ficam no painel do dia (no celular e no tablet, atrás dos três pontinhos)
  const tresPontos = page.getByRole('button', { name: /^Abrir o painel/ });
  if (await tresPontos.isVisible()) await tresPontos.click();
  await page.getByRole('button', { name: /^Pendentes/ }).click();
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

const TELAS = ['/', '/agenda', '/clientes', '/resultados', '/ajustes', '/ajustes/procedimentos', '/ajustes/link', '/ajustes/google', '/ajustes/dados'];

test('as telas abrem sem erros, sem rolagem para o lado e com alvos de toque do tamanho certo', async ({ page }, info) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(e.message));
  page.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });
  // toque: botões de pelo menos 40 px e horários da linha do tempo de 30 px (a tela é mais densa a pedido do dono);
  // computador (mouse): mais compacto, ícones menores
  const toque = info.project.use.hasTouch === true;
  const minimo = toque ? 40 : 28;
  for (const url of TELAS) {
    await page.goto(url);
    await expect(page.locator('.estado-tela[role="status"]')).toHaveCount(0, { timeout: 10_000 });
    const largura = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(largura[0], `rolagem para o lado em ${url}`).toBeLessThanOrEqual(largura[1]);
    const pequenos = await page.evaluate(([min]) => {
      const alvos = document.querySelectorAll<HTMLElement>('.aba, .marcar, .btn-primario, .btn-secundario, .chip, .icon-btn, .escolha, .pagamento, .doca-livre');
      // links de texto e horários da linha do tempo: mais baixos, mas ainda fáceis de acertar
      const livres = document.querySelectorAll<HTMLElement>('.tl .livre, .tl button.ev');
      const medir = (el: HTMLElement, m: number) => ({ texto: el.textContent?.trim().slice(0, 30), altura: el.getBoundingClientRect().height, m });
      return [
        ...[...alvos].filter(el => el.offsetParent !== null).map(el => medir(el, min)),
        ...[...livres].filter(el => el.offsetParent !== null).map(el => medir(el, 29)),
      ].filter(x => x.altura < x.m);
    }, [minimo]);
    expect(pequenos, `alvos pequenos demais em ${url}`).toEqual([]);
  }
  expect(erros).toEqual([]);
});

test('Hoje mostra pelo menos meio dia de trabalho de uma vez', async ({ page }) => {
  await abrirHoje(page);
  // altura visível da linha do tempo, em minutos (pela posição das horas cheias)
  const minutosVisiveis = await page.evaluate(() => {
    const rol = document.querySelector<HTMLElement>('.tl-rolagem')!;
    const horas = [...document.querySelectorAll<HTMLElement>('.hora')].map(h => ({ y: h.offsetTop, min: parseInt(h.textContent ?? '0', 10) * 60 }));
    const pxPorMin = (horas[horas.length - 1].y - horas[0].y) / (horas[horas.length - 1].min - horas[0].min);
    return rol.clientHeight / pxPorMin;
  });
  expect(minutosVisiveis).toBeGreaterThanOrEqual(4 * 60);
});

test('passar o dedo ou as setas levam ao dia seguinte e voltam', async ({ page }, info) => {
  await abrirHoje(page);
  const titulo = page.locator('.cabeca-dia .data').first();
  const hoje = await titulo.textContent();
  const proximo = page.getByRole('button', { name: 'Próximo dia' }).first();
  if ((info.project.use.viewport?.width ?? 0) < 600) {
    // no celular não há setas: troca de dia passando o dedo
    await expect(proximo).toBeHidden();
    await deslizar(page, '.tl-rolagem', -1);
  } else {
    // setas à direita da data (longe da seta do painel)
    const data = (await titulo.boundingBox())!;
    expect((await proximo.boundingBox())!.x).toBeGreaterThan(data.x + data.width - 1);
    await proximo.click();
  }
  await expect(titulo).not.toHaveText(hoje!);
  await expect(page.getByRole('button', { name: 'Hoje', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hoje', exact: true }).click();
  await expect(titulo).toHaveText(hoje!);
  if (info.project.use.hasTouch) {
    await deslizar(page, '.tl-rolagem', -1);
    await expect(titulo).not.toHaveText(hoje!);
    await deslizar(page, '.tl-rolagem', 1);
    await expect(titulo).toHaveText(hoje!);
  } else {
    await page.keyboard.press('ArrowRight');
    await expect(titulo).not.toHaveText(hoje!);
    await page.keyboard.press('ArrowLeft');
    await expect(titulo).toHaveText(hoje!);
  }
});

/** Dedo para o lado: -1 puxa para a esquerda (próximo), 1 para a direita (anterior). */
async function deslizar(page: Page, seletor: string, lado: -1 | 1) {
  await page.locator(seletor).first().evaluate((el, lado) => {
    const r = el.getBoundingClientRect();
    const y = r.top + r.height / 2, x0 = r.left + r.width / 2, x1 = x0 + lado * 160;
    const toque = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [toque(x0)], changedTouches: [toque(x0)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [toque(x1)], bubbles: true }));
  }, lado);
}

test('sem internet, mostra a última agenda salva e avisa', async ({ page }) => {
  await abrirHoje(page);
  const primeiro = await page.locator('.tl .ev.atend .ev-nome').first().textContent();
  await page.route('**/api/**', r => r.abort('internetdisconnected'));
  await page.reload();
  await expect(page.locator('.sem-internet').first()).toContainText('Sem internet');
  await expect(page.locator('.tl .ev.atend .ev-nome').first()).toHaveText(primeiro!);
});

test('semana em grade como no Google Agenda: sete dias, compromissos da faculdade e livres para marcar', async ({ page }, info) => {
  await page.goto('/agenda');
  await page.getByRole('group', { name: 'Ver por' }).getByRole('button', { name: 'Semana' }).click();
  await expect(page.locator('.gs-col')).toHaveCount(7);
  await expect(page.locator('.gs-dia.hoje')).toHaveCount(1);
  // compromissos do Google (a demonstração tem aulas da faculdade) aparecem com o título
  await expect(page.locator('.gs-google').first()).toBeVisible();
  const semana = await page.locator('.agenda-titulo').getAttribute('aria-label');
  // trocar de semana: setas no computador, dedo no celular e tablet
  if (info.project.use.hasTouch) await deslizar(page, '.gs-rolagem', -1);
  else await page.keyboard.press('ArrowRight');
  await expect(page.locator('.agenda-titulo')).not.toHaveAttribute('aria-label', semana!);
  // um horário livre leva direto ao Marcar, já no dia e na hora
  const livre = page.locator('.gs-livre').first();
  await livre.scrollIntoViewIfNeeded();
  await livre.click();
  await expect(page.locator('.folha')).toBeVisible();
  await expect(page.locator('.folha-contexto')).toBeVisible();
});

test('mês em grade: tocar num dia abre o dia', async ({ page }) => {
  await page.goto('/agenda');
  await page.getByRole('group', { name: 'Ver por' }).getByRole('button', { name: 'Mês' }).click();
  await expect(page.locator('.gm-dia').first()).toBeVisible();
  expect(await page.locator('.gm-dia').count()).toBeGreaterThanOrEqual(28);
  await expect(page.locator('.gm-dia.hoje')).toHaveCount(1);
  await page.locator('.gm-dia.hoje').click();
  await expect(page.getByRole('group', { name: 'Ver por' }).getByRole('button', { name: 'Dia' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.tl')).toBeVisible();
});

test('o telefone da cliente abre a conversa no WhatsApp', async ({ page }) => {
  const { clientes } = await (await page.request.get('/api/clientes?todas=1')).json() as { clientes: { id: string; telefone: string | null }[] };
  const comTelefone = clientes.find(c => c.telefone)!;
  await page.goto(`/clientes/${comTelefone.id}`);
  const tel = page.locator('.cliente-tel').first();
  await expect(tel).toHaveAttribute('href', /^https:\/\/wa\.me\/55\d{10,11}$/);
  await expect(tel).toHaveAttribute('target', '_blank');
});

test('na tela larga, o menu e o painel do lado se escondem e voltam na seta flutuante', async ({ page }, info) => {
  test.skip((info.project.use.viewport?.width ?? 0) < 1000, 'só na tela larga');
  await abrirHoje(page);
  await page.getByRole('button', { name: 'Esconder o menu' }).click();
  await expect(page.locator('nav.abas')).toBeHidden();
  await expect(page.locator('.marcar-topo')).toBeVisible();
  await page.getByRole('button', { name: 'Esconder o painel' }).click();
  await expect(page.locator('.doca')).toBeHidden();
  // as setas continuam à vista, viradas para o lado em que a coluna volta
  await expect(page.getByRole('button', { name: 'Mostrar o menu' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Mostrar o painel' })).toBeInViewport();
  // continua assim ao voltar
  await page.reload();
  await expect(page.locator('nav.abas')).toBeHidden();
  await page.getByRole('button', { name: 'Mostrar o menu' }).click();
  await expect(page.locator('nav.abas')).toBeVisible();
  await page.getByRole('button', { name: 'Mostrar o painel' }).click();
  await expect(page.locator('.doca')).toBeVisible();
});

test('cada item de Ajustes do menu abre a sua própria página', async ({ page }, info) => {
  test.skip((info.project.use.viewport?.width ?? 0) < 1000, 'o menu com os itens só aparece na tela larga');
  await abrirHoje(page);
  const menu = page.locator('nav.abas');
  for (const [rotulo, url, titulo] of [
    ['Link de agendamento', '/ajustes/link', 'Agendamento pela cliente'],
    ['Google Agenda', '/ajustes/google', 'Google Agenda'],
    ['Planilhas e cópia', '/ajustes/dados', 'Dados'],
  ] as const) {
    await menu.getByRole('link', { name: rotulo }).click();
    await expect(page).toHaveURL(new RegExp(`${url}$`));
    await expect(menu.getByRole('link', { name: rotulo })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 2, name: new RegExp(titulo) })).toBeVisible();
    // só aquela parte, não a página geral
    await expect(page.getByRole('heading', { name: 'Horário de atendimento' })).toHaveCount(0);
  }
  await menu.getByRole('link', { name: 'Todos os ajustes' }).click();
  await expect(page).toHaveURL(/\/ajustes$/);
});

test('o card do agendamento abre no centro com horário, valor e WhatsApp, e o calendário do painel abre o dia', async ({ page }) => {
  await abrirHoje(page);
  // sem valores nos cards da linha do tempo
  await expect(page.locator('.tl .ev-lado').filter({ hasText: 'R$' })).toHaveCount(0);
  await page.locator('.tl .ev.atend.st-marcado').first().click();
  const card = page.getByRole('dialog');
  await expect(card.locator('.card-hora')).toBeVisible();
  await expect(card.locator('.card-info')).toContainText('R$');
  // centralizado na tela
  const caixa = (await card.boundingBox())!;
  const tela = page.viewportSize()!;
  expect(Math.abs(caixa.x + caixa.width / 2 - tela.width / 2)).toBeLessThan(4);
  await card.getByRole('button', { name: 'Fechar' }).click();

  const tresPontos = page.getByRole('button', { name: /^Abrir o painel/ });
  if (await tresPontos.isVisible()) await tresPontos.click();
  const cal = page.locator('.cal:visible');
  await expect(cal.locator('.cal-n').first()).toBeVisible();
  await cal.locator('.cal-dia:not(.hoje)').filter({ has: page.locator('.cal-n') }).last().click();
  await expect(page).toHaveURL(/\/agenda$/);
  await expect(page.getByRole('group', { name: 'Ver por' }).getByRole('button', { name: 'Dia' })).toHaveAttribute('aria-pressed', 'true');
});

test('o painel mostra os horários livres; quando os de hoje acabam, mostra os do próximo dia', async ({ page }) => {
  await abrirHoje(page);
  const tresPontos = page.getByRole('button', { name: /^Abrir o painel/ });
  if (await tresPontos.isVisible()) await tresPontos.click();
  const lista = page.locator('.doca-livres:visible');
  await expect(lista.locator('.doca-titulo')).toHaveText('Livre hoje');
  await lista.locator('.doca-livre').first().click();
  await expect(page.getByRole('dialog').locator('.folha-contexto')).toBeVisible();

  // fim do dia (ou folga): sem livres hoje, o painel mostra o próximo dia de trabalho
  await page.route('**/api/dia?*', async rota => {
    const r = await rota.fetch();
    const dia = await r.json();
    await rota.fulfill({ response: r, json: { ...dia, livres: [] } });
  });
  await abrirHoje(page);
  if (await tresPontos.isVisible()) await tresPontos.click();
  await expect(lista.locator('.doca-titulo')).toHaveText(/^Livre (amanhã|segunda|terça|quarta|quinta|sexta|sábado)/);
  await lista.locator('.doca-livre').first().click();
  await expect(page.getByRole('dialog').locator('.folha-contexto')).toBeVisible();
});

test('cliente nova direto no Marcar, com nome e telefone', async ({ page }) => {
  await abrirHoje(page);
  await page.locator('.tl .livre').first().click();
  const folha = page.getByRole('dialog');
  await folha.getByRole('button', { name: 'Cliente nova' }).click();
  await folha.getByLabel('Nome').fill('bianca teste nova');
  await folha.getByLabel('Telefone (opcional)').fill('(44) 98888-1234');
  await folha.getByRole('button', { name: 'Salvar e continuar' }).click();
  // tocar no procedimento só marca: dá para somar vários e seguir no botão de baixo
  await folha.locator('.proc-principal').nth(0).click();
  await folha.locator('.proc-principal').nth(1).click();
  await expect(folha.locator('.proc-principal').nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(folha.locator('.proc-principal').nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(folha.getByRole('button', { name: /^Seguir com / })).toContainText('+');
  await folha.getByRole('button', { name: /^Seguir com / }).click();
  await folha.getByRole('button', { name: /^Marcar( mesmo assim)?$/ }).click();
  await expect(page.locator('.aviso')).toContainText('Marcado: Bianca');
  const todas = await (await page.request.get('/api/clientes?todas=1')).json() as { clientes: { nome: string; telefone?: string | null }[] };
  expect(todas.clientes.some(c => c.nome === 'Bianca Teste Nova')).toBeTruthy();
});

test('ao finalizar, agendar o retorno abre o Marcar na escolha do procedimento, com o de agora no topo', async ({ page }) => {
  await abrirHoje(page);
  const doca = page.locator('.doca');
  const nome = (await doca.locator('.doca-nome').first().textContent())!.split(' ')[0];
  await doca.getByRole('button', { name: 'Finalizar' }).click();
  const folha = page.getByRole('dialog');
  await folha.getByLabel(`Agendar o retorno de ${nome}`).check();
  await folha.getByRole('button', { name: 'Pix', exact: true }).click();
  await expect(page.locator('.aviso')).toContainText(`${nome} finalizada`);
  // começa no procedimento (o retorno pode ser para outro); o de agora vem como atalho
  await expect(folha.locator('.folha-quem')).toContainText(nome);
  await expect(folha.locator('.escolha.habitual')).toContainText('O mesmo de agora');
  await expect(folha.locator('.escolha.habitual')).toHaveAttribute('aria-pressed', 'true');
  await folha.getByRole('button', { name: /^Seguir com / }).click();
  await folha.locator('.chips-dias .chip').filter({ hasNotText: 'Outro dia' }).first().click();
  await folha.locator('.horarios .horario').first().click();
  await folha.getByRole('button', { name: /^Marcar( mesmo assim)?$/ }).click();
  await expect(page.locator('.aviso')).toContainText(`Marcado: ${nome}`);
});

test('a janela do Marcar cabe na tela em todos os passos, mesmo com a fileira de dias', async ({ page }) => {
  await abrirHoje(page);
  await page.locator('nav .marcar').click();
  const folha = page.getByRole('dialog');
  await folha.getByRole('button', { name: 'Cliente nova' }).click();
  await folha.getByLabel('Nome').fill('laura teste');
  await folha.getByRole('button', { name: 'Salvar e continuar' }).click();
  await folha.locator('.proc-principal').first().click();
  await folha.getByRole('button', { name: /^Seguir com / }).click();
  await expect(folha.locator('.horarios .horario').first()).toBeVisible();
  const caixa = await folha.boundingBox();
  const largura = page.viewportSize()!.width;
  expect(caixa!.x).toBeGreaterThanOrEqual(0);
  expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(largura);
});

test('a cliente marca sozinha pelo link e a Rafaela vê em Hoje', async ({ page, browser }) => {
  // página pública, sem nada do app (outro contexto: a cliente não tem login nem cache)
  await page.goto('/');
  const base = new URL(page.url()).origin;
  const r = await page.request.patch('/api/link', { data: { whatsapp: '(44) 99999-0000' }, headers: { origin: base } });
  expect(r.ok()).toBeTruthy();
  const cliente = await browser.newPage({ viewport: page.viewportSize()! });
  await cliente.goto('/agendar/demo');
  await expect(cliente.getByRole('heading', { name: 'Agende seu horário' })).toBeVisible();
  await expect(cliente.locator('nav.abas')).toHaveCount(0);
  await cliente.locator('.pub-proc').filter({ hasText: 'LED axila' }).click();
  await cliente.getByRole('button', { name: 'Escolher horário' }).click();
  // calendário do mês: dias sem horário ficam apagados; dá para ir aos próximos meses
  const cal = cliente.locator('.pub-cal');
  await expect(cal.getByRole('radio', { checked: true })).toHaveCount(1);
  await expect(cal.locator('.pub-cal-dia:disabled').first()).toBeVisible();
  await cal.getByRole('button', { name: 'Próximo mês' }).click();
  await expect(cal.getByRole('button', { name: 'Mês anterior' })).toBeEnabled();
  await cal.locator('.pub-cal-dia.livre').first().click();
  await cliente.locator('.pub-hora').first().click();
  await cliente.getByRole('button', { name: 'Continuar' }).click();
  await cliente.getByLabel('Nome').fill('laura link teste');
  await cliente.getByLabel('WhatsApp com DDD').fill('(44) 99777-1234');
  await cliente.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await expect(cliente.getByRole('heading', { name: /Horário marcado, Laura!/ })).toBeVisible();
  // a mensagem no WhatsApp já vai escrita com os dados do horário
  const zap = cliente.getByRole('link', { name: 'Enviar mensagem no WhatsApp' });
  const href = (await zap.getAttribute('href'))!;
  expect(href).toMatch(/^https:\/\/wa\.me\/5544999990000\?text=/);
  const texto = decodeURIComponent(href.split('text=')[1]);
  expect(texto).toContain('LED axila');
  expect(texto).toContain('Nome: Laura Link Teste');
  expect(texto).toMatch(/às \d{1,2}h/);
  const largura = cliente.viewportSize()!.width;
  expect(await cliente.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura);
  await cliente.close();

  await abrirHoje(page);
  const sino = page.getByRole('button', { name: /Notificações: 1 novo horário pelo link/ });
  await expect(sino).toBeVisible();
  await sino.click();
  const painel = page.getByRole('dialog', { name: 'Notificações' });
  await expect(painel).toContainText('Laura Link Teste marcou pelo link');
  await painel.getByRole('button', { name: /Laura Link Teste/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Marcado pela cliente no link');
  // depois de ver, o número some do sino
  await page.keyboard.press('Escape');
  // (as perguntas de pós-sessão da demonstração continuam no sino)
  const depois = page.getByRole('button', { name: /^Notificações/ });
  await expect(depois).toBeVisible();
  await expect(depois).not.toHaveAttribute('aria-label', /pelo link/, { timeout: 10_000 });
});
