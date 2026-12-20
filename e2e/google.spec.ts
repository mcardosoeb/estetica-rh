import { expect, test, type Page } from '@playwright/test';

/**
 * Google Agenda de ponta a ponta, contra um Google de mentira (e2e/google-falso.mjs):
 * entrar com a conta autorizada, conectar, escolher a agenda, ver um compromisso de lá,
 * marcar aqui (vai para lá sem convite), mudar lá (o app segue e avisa), cancelar aqui (some de lá)
 * e desconectar (nada é apagado lá). Integração: basta um tamanho de tela.
 */
const GOOGLE = 'http://localhost:3299';
const AGENDA = 'clinica@teste';

interface EventoFalso { id: string; status: string; summary?: string; start?: { dateTime?: string }; end?: { dateTime?: string }; extendedProperties?: { private?: Record<string, string> } }
interface EstadoFalso { eventos: Record<string, EventoFalso[]>; pedidos: { metodo: string; caminho: string; consulta: Record<string, string>; corpo?: Record<string, unknown> }[]; revogados: number }

test.beforeEach(({ }, info) => {
  test.skip(info.project.name !== 'computador', 'integração com o Google: um tamanho de tela basta');
});

async function google(page: Page): Promise<EstadoFalso> {
  return (await page.request.get(`${GOOGLE}/_controle/estado`)).json();
}

async function sincronizarAgora(page: Page) {
  await page.goto('/ajustes#google');
  const secao = page.locator('#google');
  // "Em dia com o Google" já pode estar na tela antes do clique: espera a resposta da rodada pedida
  const resposta = page.waitForResponse(r => r.url().endsWith('/api/google/sincronizar') && r.request().method() === 'POST');
  await secao.getByRole('button', { name: 'Sincronizar agora' }).click();
  expect((await resposta).ok()).toBeTruthy();
  await expect(secao.getByText(/^Em dia com o Google/)).toBeVisible();
}

test.afterEach(async ({ page, baseURL }) => {
  // deixa a demonstração como estava: sem Google (e aberta sem login)
  await page.request.post('/api/google/desconectar', { data: {}, headers: { origin: baseURL ?? '' } });
});

test('entrar, conectar, marcar, mudar no Google, cancelar no app e desconectar', async ({ page, baseURL }) => {
  await page.request.post(`${GOOGLE}/_controle/zerar`);
  const origem = { origin: baseURL ?? '' };

  // 1. entrar com a conta autorizada e voltar para a demonstração
  await page.goto('/api/entrar/google?para=demo');
  await expect(page.locator('.tl')).toBeVisible();
  await page.request.post('/api/demo/reiniciar', { data: { tipo: 'comum' }, headers: origem });

  // 2. conectar e escolher a agenda
  await page.goto('/ajustes#google');
  const secao = page.locator('#google');
  await secao.getByRole('link', { name: 'Conectar Google Agenda' }).click();
  await expect(secao.getByText('Google conectado.')).toBeVisible();
  await secao.getByRole('listitem').filter({ hasText: 'Clínica' }).click();
  await expect(page.locator('.aviso')).toContainText('A agenda está ligada ao app');
  await expect(secao.locator('.secao-texto', { hasText: 'Clínica' })).toContainText('ela@teste.com');

  // 3. um compromisso criado no Google aparece no app
  const estado = await (await page.request.get('/api/estado')).json() as { agora: number };
  const amanha = new Date(estado.agora + 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  await page.request.post(`${GOOGLE}/_controle/evento`, {
    data: { agenda: AGENDA, ev: { id: 'dentista0001', summary: 'Dentista', start: { dateTime: `${amanha}T07:00:00-03:00` }, end: { dateTime: `${amanha}T07:40:00-03:00` } } },
  });
  await sincronizarAgora(page);
  const diaAmanha = await (await page.request.get(`/api/dia?data=${amanha}`)).json() as { compromissos: { titulo: string }[] };
  expect(diaAmanha.compromissos.map(c => c.titulo)).toContain('Dentista');

  // 4. marcar no app: o evento vai para o Google, sem convite e com o id do atendimento
  const horarios = await (await page.request.get('/api/horarios?dias=8')).json() as { dias: { data: string; rotulo: string; livres: [number, number][] }[] };
  const alvo = horarios.dias.slice(1).find(d => d.livres.some(([s, e]) => e - s >= 60))!;
  await page.goto('/');
  await page.locator('nav .marcar').click();
  const folha = page.getByRole('dialog');
  await folha.locator('.lista-escolha .escolha').first().click();
  await folha.locator('.proc-principal').first().waitFor();
  if (!(await folha.locator('.escolha.habitual.marcado').count())) await folha.locator('.proc-principal').first().click();
  await folha.getByRole('button', { name: /^Seguir com / }).click();
  await folha.locator('.chips-dias .chip', { hasText: alvo.rotulo }).click();
  await folha.locator('.horarios .horario').first().click();
  await folha.getByRole('button', { name: /^Marcar( mesmo assim)?$/ }).click();
  await expect(page.locator('.aviso')).toContainText('Marcado');

  let doApp: EventoFalso | undefined;
  await expect.poll(async () => {
    doApp = (await google(page)).eventos[AGENDA].find(e => e.extendedProperties?.private?.encaixe === '1');
    return doApp?.status;
  }, { timeout: 10_000 }).toBe('confirmed');
  const insercao = (await google(page)).pedidos.find(p => p.metodo === 'POST' && p.caminho.endsWith('/events'))!;
  expect(insercao.consulta.sendUpdates).toBe('none');
  expect(insercao.corpo).not.toHaveProperty('attendees');
  const id = doApp!.id;
  expect(doApp!.extendedProperties!.private!.encaixeId).toBe(id);

  // 5. ela muda o horário no Google: o app segue e avisa em Hoje
  const mais1h = (iso: string) => new Date(Date.parse(iso) + 3600000).toISOString();
  await page.request.post(`${GOOGLE}/_controle/alterar`, {
    data: { agenda: AGENDA, id, mudancas: { start: { dateTime: mais1h(doApp!.start!.dateTime!) }, end: { dateTime: mais1h(doApp!.end!.dateTime!) } } },
  });
  const antes = await (await page.request.get(`/api/atendimentos/${id}`)).json() as { atendimento: { inicio: number } };
  await sincronizarAgora(page);
  const depois = await (await page.request.get(`/api/atendimentos/${id}`)).json() as { atendimento: { inicio: number } };
  expect(depois.atendimento.inicio).toBe(antes.atendimento.inicio + 60);
  await page.goto('/');
  const avisos = page.locator('.avisos-google');
  await expect(avisos).toContainText('mudou de horário no Google Agenda');
  await avisos.getByRole('button', { name: 'Entendi' }).click();
  await expect(avisos).toHaveCount(0);

  // 6. cancelar no app tira do Google
  const r = await page.request.patch(`/api/atendimentos/${id}`, { data: { acao: 'cancelar' }, headers: origem });
  expect(r.ok()).toBeTruthy();
  await expect.poll(async () => (await google(page)).eventos[AGENDA].find(e => e.id === id)?.status, { timeout: 10_000 }).toBe('cancelled');

  // 7. desconectar: o Google revoga o acesso, nada é apagado lá e os compromissos de lá saem daqui
  await page.goto('/ajustes#google');
  await secao.getByRole('button', { name: 'Desconectar' }).click();
  await secao.getByRole('button', { name: 'Desconectar' }).click();
  await expect(page.locator('.aviso')).toContainText('Google desconectado');
  const fim = await google(page);
  expect(fim.revogados).toBe(1);
  expect(fim.eventos[AGENDA].find(e => e.id === 'dentista0001')?.status).toBe('confirmed');
  const diaDepois = await (await page.request.get(`/api/dia?data=${amanha}`)).json() as { compromissos: { titulo: string }[] };
  expect(diaDepois.compromissos.map(c => c.titulo)).not.toContain('Dentista');
});

test('a agenda real começa vazia e leva a cadastrar os procedimentos', async ({ page }) => {
  await page.request.post(`${GOOGLE}/_controle/zerar`);
  await page.goto('/api/entrar/google');
  await expect(page.locator('nav .marcar')).toBeVisible();
  await expect(page.getByText('Dados fictícios')).toHaveCount(0);
  await page.locator('nav .marcar').click();
  const folha = page.getByRole('dialog');
  await folha.getByRole('button', { name: 'Só procurar horário' }).click();
  await expect(folha.getByText(/Ainda não há procedimentos/)).toBeVisible();
  await folha.getByRole('link', { name: 'Cadastrar procedimentos' }).click();
  await expect(page).toHaveURL(/\/ajustes\/procedimentos$/);
  await expect(page.getByText('Nenhum procedimento ainda.')).toBeVisible();
});

test('conta fora da lista de autorizados não entra', async ({ page }) => {
  await page.request.post(`${GOOGLE}/_controle/zerar`);
  await page.request.post(`${GOOGLE}/_controle/conta`, { data: { email: 'outra@teste.com' } });
  await page.goto('/api/entrar/google');
  await expect(page.locator('.entrar-nota.erro-texto')).toContainText('não está autorizada');
  const r = await page.request.get('/api/estado');
  expect((await r.json()).mundo).toBe('demo');
});
