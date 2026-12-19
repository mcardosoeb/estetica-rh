/**
 * Variáveis de ambiente. Segredos ficam só aqui (nunca no código nem no banco em texto puro).
 * Veja .env.example para a lista completa.
 */
import path from 'node:path';

function lista(valor: string | undefined): string[] {
  return (valor ?? '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
}

export const ambiente = {
  /** Pasta dos bancos (no Railway, o caminho do volume persistente). */
  pastaDados: path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || path.join(process.cwd(), 'dados')),
  emailsAutorizados: lista(process.env.EMAILS_AUTORIZADOS),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  /** 32 bytes em base64. Gere com: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" */
  chaveCriptografia: process.env.CHAVE_CRIPTOGRAFIA || '',
  /** Endereço público do app (ex.: https://agenda.up.railway.app). Usado nos endereços de retorno do Google. */
  urlBase: (process.env.URL_BASE || '').replace(/\/$/, ''),
  /** Demonstração aberta sem login (dados fictícios). "0" exige login também na demonstração. */
  demoAberta: process.env.DEMO_ABERTA !== '0',
  /** Endereço da API do Google (trocado nos testes por um servidor falso). */
  googleApi: process.env.GOOGLE_API_URL || 'https://www.googleapis.com',
  googleOauth: process.env.GOOGLE_OAUTH_URL || 'https://oauth2.googleapis.com',
  googleAuth: process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com',
  producao: process.env.NODE_ENV === 'production',
};

export function googleConfigurado(): boolean {
  return Boolean(ambiente.googleClientId && ambiente.googleClientSecret && ambiente.chaveCriptografia);
}
