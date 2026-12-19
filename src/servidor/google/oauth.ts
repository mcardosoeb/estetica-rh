/**
 * Login e conexão com o Google (OAuth 2.0 com PKCE), sem bibliotecas.
 * - Entrar: só "openid email" (descobre quem é e confere a lista de e-mails autorizados).
 * - Conectar a agenda: escopos mínimos da agenda, com acesso offline (token de renovação).
 * Os tokens ficam criptografados no sistema.db; nada disso vai para logs.
 */
import { createHash, randomBytes } from 'node:crypto';
import { isoDe, msDe } from '@/lib/tempo';
import type { Mundo } from '@/lib/tipos';
import { ErroAgenda } from '../acoes';
import { ambiente } from '../ambiente';
import { bancoDoSistema, type Banco } from '../banco';
import { cifrar, decifrar } from '../cripto';
import { ErroReconectar } from './api';
import { lerConexao } from './conexao';

export const ESCOPOS_AGENDA = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events.owned',
];
const ESCOPOS_ENTRAR = ['openid', 'email'];
const VALIDADE_ESTADO_MS = 10 * 60000;

/** Entrar (e ir para os dados reais ou para a demonstração) ou conectar a agenda de um mundo. */
export type Proposito = 'entrar' | 'entrar:demo' | `conectar:${Mundo}`;

/** Endereço de retorno registrado no Google Cloud (precisa ser idêntico ao cadastrado). */
export function enderecoDeRetorno(req: Request): string {
  return `${urlBase(req)}/api/google/retorno`;
}

/** URL_BASE em produção; em desenvolvimento, o endereço do próprio pedido. */
export function urlBase(req: Request): string {
  if (ambiente.urlBase) return ambiente.urlBase;
  if (ambiente.producao) throw new ErroAgenda('configuracao', 'Falta configurar URL_BASE no servidor.', 500);
  const u = new URL(req.url);
  return `${u.protocol}//${u.host}`;
}

function base64url(b: Buffer): string {
  return b.toString('base64url');
}

/** Começa o login ou a conexão: guarda estado + verificador PKCE e devolve o endereço do Google. */
export function iniciarAutorizacao(sis: Banco, proposito: Proposito, retorno: string, agoraMs: number, dica?: string | null): { url: string; estado: string } {
  const estado = base64url(randomBytes(24));
  const verificador = base64url(randomBytes(48));
  const desafio = base64url(createHash('sha256').update(verificador).digest());
  sis.prepare('DELETE FROM oauth_estados WHERE criado_em < ?').run(isoDe(agoraMs - VALIDADE_ESTADO_MS));
  sis.prepare('INSERT INTO oauth_estados (estado, proposito, verificador, criado_em) VALUES (?, ?, ?, ?)').run(estado, proposito, verificador, isoDe(agoraMs));
  const conectar = proposito.startsWith('conectar:');
  const p = new URLSearchParams({
    client_id: ambiente.googleClientId,
    redirect_uri: retorno,
    response_type: 'code',
    scope: (conectar ? [...ESCOPOS_ENTRAR, ...ESCOPOS_AGENDA] : ESCOPOS_ENTRAR).join(' '),
    state: estado,
    code_challenge: desafio,
    code_challenge_method: 'S256',
  });
  if (conectar) {
    p.set('access_type', 'offline');
    p.set('prompt', 'consent');
  } else {
    p.set('prompt', 'select_account');
  }
  if (dica) p.set('login_hint', dica);
  return { url: `${ambiente.googleAuth}/o/oauth2/v2/auth?${p}`, estado };
}

/** Usa (e apaga) o estado guardado. Vale uma vez e por 10 minutos. */
export function consumirEstado(sis: Banco, estado: string, agoraMs: number): { proposito: Proposito; verificador: string } | null {
  const r = sis.prepare('SELECT proposito, verificador, criado_em FROM oauth_estados WHERE estado = ?').get(estado) as
    { proposito: Proposito; verificador: string; criado_em: string } | undefined;
  if (!r) return null;
  sis.prepare('DELETE FROM oauth_estados WHERE estado = ?').run(estado);
  if (agoraMs - msDe(r.criado_em) > VALIDADE_ESTADO_MS) return null;
  return { proposito: r.proposito, verificador: r.verificador };
}

interface RespostaToken {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
}

async function postarToken(corpo: Record<string, string>): Promise<RespostaToken> {
  let r: Response;
  try {
    r = await fetch(`${ambiente.googleOauth}/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: ambiente.googleClientId, client_secret: ambiente.googleClientSecret, ...corpo }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new ErroAgenda('google_rede', 'Sem conexão com o Google. Tente de novo.', 502);
  }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (dados?.error === 'invalid_grant') throw new ErroReconectar('A autorização do Google não vale mais.');
    throw new ErroAgenda('google', 'O Google recusou a autorização. Tente de novo.', 502);
  }
  return dados as RespostaToken;
}

export interface Identidade {
  email: string;
  emailVerificado: boolean;
}

/**
 * Lê o id_token. Ele veio direto do endpoint de token do Google, por TLS, então dispensa conferir
 * a assinatura (OpenID Connect, 3.1.3.7); conferimos emissor, público e validade.
 */
export function lerIdToken(idToken: string, agoraMs: number): Identidade {
  const partes = idToken.split('.');
  if (partes.length !== 3) throw new ErroAgenda('google', 'Resposta inesperada do Google.', 502);
  const c = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8')) as { iss?: string; aud?: string; exp?: number; email?: string; email_verified?: boolean };
  const emissorOk = c.iss === 'https://accounts.google.com' || c.iss === 'accounts.google.com';
  if (!emissorOk || c.aud !== ambiente.googleClientId || !c.exp || c.exp * 1000 < agoraMs - 60000 || !c.email) {
    throw new ErroAgenda('google', 'Resposta inesperada do Google.', 502);
  }
  return { email: c.email.trim().toLowerCase(), emailVerificado: c.email_verified === true };
}

/** Troca o código do retorno por tokens. */
export async function trocarCodigo(codigo: string, verificador: string, retorno: string, agoraMs: number) {
  const t = await postarToken({ grant_type: 'authorization_code', code: codigo, code_verifier: verificador, redirect_uri: retorno });
  if (!t.id_token) throw new ErroAgenda('google', 'Resposta inesperada do Google.', 502);
  return { ...t, identidade: lerIdToken(t.id_token, agoraMs), escopos: (t.scope ?? '').split(' ').filter(Boolean) };
}

export function temEscoposDaAgenda(escopos: string[]): boolean {
  return ESCOPOS_AGENDA.every(e => escopos.includes(e));
}

/** Guarda a conexão do mundo (tokens criptografados). */
export function salvarConexao(sis: Banco, mundo: Mundo, d: { email: string; refresh: string; access: string; expiraMs: number; escopos: string[] }, agoraMs: number) {
  sis.prepare(`INSERT INTO conexoes_google (mundo, email, refresh_cifrado, access_cifrado, access_expira, escopos, calendario_id, calendario_nome, conectado_em, estado, erro)
    VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, 'ok', NULL)
    ON CONFLICT(mundo) DO UPDATE SET email = excluded.email, refresh_cifrado = excluded.refresh_cifrado, access_cifrado = excluded.access_cifrado,
      access_expira = excluded.access_expira, escopos = excluded.escopos, conectado_em = excluded.conectado_em, estado = 'ok', erro = NULL,
      calendario_id = CASE WHEN conexoes_google.email = excluded.email THEN conexoes_google.calendario_id ELSE NULL END,
      calendario_nome = CASE WHEN conexoes_google.email = excluded.email THEN conexoes_google.calendario_nome ELSE NULL END`)
    .run(mundo, d.email, cifrar(d.refresh), cifrar(d.access), isoDe(d.expiraMs), d.escopos.join(' '), isoDe(agoraMs));
}

/** Token de acesso válido para o mundo; renova com o token de renovação quando preciso. */
export function provedorDeToken(mundo: Mundo, sis: Banco = bancoDoSistema()) {
  return async (forcarNovo = false): Promise<string> => {
    const c = lerConexao(mundo, sis);
    if (!c || c.estado === 'reconectar') throw new ErroReconectar('Conecte o Google Agenda de novo.');
    const agora = Date.now();
    if (!forcarNovo && c.access_cifrado && c.access_expira && msDe(c.access_expira) - agora > 60000) return decifrar(c.access_cifrado);
    try {
      const t = await postarToken({ grant_type: 'refresh_token', refresh_token: decifrar(c.refresh_cifrado) });
      sis.prepare('UPDATE conexoes_google SET access_cifrado = ?, access_expira = ? WHERE mundo = ?')
        .run(cifrar(t.access_token), isoDe(agora + t.expires_in * 1000), mundo);
      if (t.refresh_token) sis.prepare('UPDATE conexoes_google SET refresh_cifrado = ? WHERE mundo = ?').run(cifrar(t.refresh_token), mundo);
      return t.access_token;
    } catch (e) {
      if (e instanceof ErroReconectar) marcarReconectar(mundo, sis);
      throw e;
    }
  };
}

export function marcarReconectar(mundo: Mundo, sis: Banco = bancoDoSistema()) {
  sis.prepare("UPDATE conexoes_google SET estado = 'reconectar', access_cifrado = NULL, erro = ? WHERE mundo = ?")
    .run('A autorização do Google venceu ou foi retirada.', mundo);
}

/** Desconecta: pede ao Google para revogar e apaga os tokens daqui. */
export async function desconectar(mundo: Mundo, sis: Banco = bancoDoSistema()): Promise<void> {
  const c = lerConexao(mundo, sis);
  if (!c) return;
  try {
    await fetch(`${ambiente.googleOauth}/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: decifrar(c.refresh_cifrado) }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    // sem rede: os tokens daqui são apagados mesmo assim
  }
  sis.prepare('DELETE FROM conexoes_google WHERE mundo = ?').run(mundo);
}
