import { randomBytes } from 'node:crypto';
import { defineConfig } from '@playwright/test';

/**
 * Testes de interface na demonstração, nos tamanhos de celular, tablet e computador.
 * Rodam contra o build de produção: `npm run build` antes de `npm run test:e2e`.
 * Cada execução começa com dados novos em .e2e-dados (nunca toca em dados reais).
 */
const PORTA = 3210;
/** Google de mentira (e2e/google-falso.mjs): login, token e agenda sem sair da máquina. */
const PORTA_GOOGLE = 3299;
const GOOGLE = `http://localhost:${PORTA_GOOGLE}`;
// Navegador já instalado em outro lugar (ex.: CHROMIUM_PATH=/caminho/do/chrome); sem isso, use `npx playwright install`.
const CHROMIUM = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORTA}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'off',
    serviceWorkers: 'block',
    launchOptions: CHROMIUM ? { executablePath: CHROMIUM } : {},
  },
  projects: [
    { name: 'celular', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'tablet', use: { viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'tablet-deitado', use: { viewport: { width: 1180, height: 820 }, hasTouch: true } },
    { name: 'computador', use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    {
      command: 'node e2e/google-falso.mjs',
      url: `${GOOGLE}/saude`,
      reuseExistingServer: false,
      env: { PORTA_GOOGLE: String(PORTA_GOOGLE), GOOGLE_CLIENT_ID: 'cliente-e2e' },
      timeout: 20_000,
    },
    {
      command: `node -e "require('fs').rmSync('.e2e-dados',{recursive:true,force:true})" && next start -p ${PORTA}`,
      port: PORTA,
      reuseExistingServer: false,
      env: {
        DATA_DIR: '.e2e-dados',
        DEMO_ABERTA: '1',
        URL_BASE: `http://localhost:${PORTA}`,
        EMAILS_AUTORIZADOS: 'ela@teste.com',
        GOOGLE_CLIENT_ID: 'cliente-e2e',
        GOOGLE_CLIENT_SECRET: 'segredo-e2e',
        CHAVE_CRIPTOGRAFIA: randomBytes(32).toString('base64'),
        GOOGLE_API_URL: GOOGLE,
        GOOGLE_OAUTH_URL: GOOGLE,
        GOOGLE_AUTH_URL: GOOGLE,
      },
      timeout: 60_000,
    },
  ],
});
