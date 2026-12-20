/**
 * Capturas de tela da demonstração nos quatro tamanhos combinados
 * (celular 390×844, tablet 820×1180 e 1180×820, computador 1440×900).
 *
 * Uso: com o app rodando (npm run dev ou npm start), rode `npm run capturas`.
 * Outra URL: BASE=http://localhost:3100 npm run capturas
 * As imagens vão para a pasta capturas/ (fora do git). Recomeça a demonstração antes.
 * No computador também fotografa Resultados (em três trechos).
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE ?? 'http://localhost:3000';
const PASTA = 'capturas';
const TAMANHOS = {
  celular: { width: 390, height: 844 },
  'tablet-em-pe': { width: 820, height: 1180 },
  'tablet-deitado': { width: 1180, height: 820 },
  computador: { width: 1440, height: 900 },
};

mkdirSync(PASTA, { recursive: true });
// navegador já instalado em outro lugar: CHROMIUM_PATH=/caminho/do/chrome
const navegador = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function recomecar(pagina) {
  const r = await pagina.request.post(`${BASE}/api/demo/reiniciar`, { data: { tipo: 'comum' }, headers: { origin: BASE } });
  if (!r.ok()) throw new Error(`Não foi possível recomeçar a demonstração (${r.status()}).`);
}

for (const [nome, viewport] of Object.entries(TAMANHOS)) {
  const contexto = await navegador.newContext({
    viewport,
    deviceScaleFactor: 2,
    hasTouch: nome !== 'computador',
    isMobile: nome === 'celular',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
  });
  const pagina = await contexto.newPage();
  const foto = async rotulo => {
    await pagina.waitForTimeout(400);
    await pagina.screenshot({ path: `${PASTA}/${nome}-${rotulo}.png` });
    console.log(`${PASTA}/${nome}-${rotulo}.png`);
  };
  // a rolagem é da área de conteúdo, não da página: leva o trecho para o topo antes da foto
  const rolarAte = seletor => pagina.locator(seletor).first().evaluate(el => el.scrollIntoView({ block: 'start' }));
  const folha = pagina.getByRole('dialog');

  await recomecar(pagina);
  await pagina.goto(`${BASE}/`);
  await pagina.locator('.tl').waitFor();
  await foto('1-hoje');

  await pagina.locator('nav .marcar').click();
  await foto('2-marcar-cliente');
  await folha.locator('.lista-escolha .escolha').first().click();
  await foto('3-marcar-procedimento');
  await folha.locator('.proc-principal').first().waitFor();
  if (!(await folha.locator('.escolha.habitual.marcado').count())) await folha.locator('.proc-principal').first().click();
  await folha.getByRole('button', { name: /^Seguir com / }).click();
  await folha.locator('.copiar-texto').waitFor();
  await foto('4-marcar-horario');
  await folha.locator('.horarios .horario').first().click();
  await foto('5-marcar-confirmar');
  await folha.getByRole('button', { name: 'Fechar' }).click();

  await pagina.locator('.doca').getByRole('button', { name: 'Finalizar' }).click();
  await folha.getByRole('button', { name: 'Pix', exact: true }).waitFor();
  await foto('6-finalizar');
  await folha.getByRole('button', { name: 'Fechar' }).click();

  await pagina.goto(`${BASE}/agenda`);
  const verPor = pagina.getByRole('group', { name: 'Ver por' });
  await verPor.getByRole('button', { name: 'Dia' }).click();
  await pagina.locator('.tl').waitFor();
  await foto('7-agenda-dia');
  await verPor.getByRole('button', { name: 'Semana' }).click();
  await pagina.locator('.gs-col').first().waitFor();
  await foto('8-agenda-semana');
  await verPor.getByRole('button', { name: 'Mês' }).click();
  await pagina.locator('.gm-dia').first().waitFor();
  await foto('8b-agenda-mes');
  await verPor.getByRole('button', { name: 'Semana' }).click();

  await pagina.goto(`${BASE}/clientes`);
  await pagina.locator('.lista-clientes').waitFor();
  await foto('9-clientes');
  await pagina.getByRole('link', { name: /Carla/ }).first().click();
  await pagina.locator('.lista-tempos').waitFor();
  await foto('10-cliente');

  await pagina.goto(`${BASE}/ajustes`);
  await pagina.locator('#expediente').waitFor();
  await foto('11-ajustes');
  await rolarAte('#dados');
  await foto('12-ajustes-dados');

  // Resultados só existe no computador (no celular e no tablet fica o resumo do dia em Hoje)
  if (nome === 'computador') {
    await pagina.goto(`${BASE}/resultados`);
    await pagina.locator('.kpis').waitFor();
    await foto('13-resultados');
    await rolarAte('.estimativa');
    await foto('14-resultados-estimativa');
  }

  await contexto.close();
}

await navegador.close();
