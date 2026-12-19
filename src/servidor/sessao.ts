/**
 * Sessões de login (dados reais). O cookie guarda um token aleatório; o banco guarda só o hash.
 * Sessão longa no aparelho dela (180 dias, renovada com o uso). Se o e-mail sair da lista
 * de autorizados, a sessão deixa de valer na hora.
 */
import { APP } from '@/lib/config';
import { isoDe, msDe } from '@/lib/tempo';
import { ambiente } from './ambiente';
import type { Banco } from './banco';
import { hashToken } from './cripto';
import { tokenAleatorio } from './ids';

const DIA = 86400000;

export function emailAutorizado(email: string | null | undefined): boolean {
  if (!email) return false;
  return ambiente.emailsAutorizados.includes(email.trim().toLowerCase());
}

export function criarSessao(sis: Banco, email: string, agoraMs: number): string {
  const token = tokenAleatorio(32);
  sis.prepare('INSERT INTO sessoes (token_hash, email, criada_em, expira_em, ultimo_uso) VALUES (?, ?, ?, ?, ?)')
    .run(hashToken(token), email.trim().toLowerCase(), isoDe(agoraMs), isoDe(agoraMs + APP.diasDeSessao * DIA), isoDe(agoraMs));
  // limpeza de sessões vencidas
  sis.prepare('DELETE FROM sessoes WHERE expira_em < ?').run(isoDe(agoraMs));
  return token;
}

export interface Sessao {
  email: string;
  /** A validade foi estendida agora: o cookie deve ser enviado de novo. */
  renovada: boolean;
}

export function lerSessao(sis: Banco, token: string | undefined | null, agoraMs: number): Sessao | null {
  if (!token || token.length < 20 || token.length > 200) return null;
  const h = hashToken(token);
  const s = sis.prepare('SELECT email, expira_em, ultimo_uso FROM sessoes WHERE token_hash = ?').get(h) as { email: string; expira_em: string; ultimo_uso: string } | undefined;
  if (!s) return null;
  if (msDe(s.expira_em) < agoraMs || !emailAutorizado(s.email)) {
    sis.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(h);
    return null;
  }
  // renova no máximo uma vez por dia (menos escrita)
  const renovada = agoraMs - msDe(s.ultimo_uso) > DIA;
  if (renovada) {
    sis.prepare('UPDATE sessoes SET ultimo_uso = ?, expira_em = ? WHERE token_hash = ?').run(isoDe(agoraMs), isoDe(agoraMs + APP.diasDeSessao * DIA), h);
  }
  return { email: s.email, renovada };
}

export function encerrarSessao(sis: Banco, token: string | undefined | null): void {
  if (!token) return;
  sis.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hashToken(token));
}

export const COOKIE_SESSAO = 'sessao';
export const COOKIE_MUNDO = 'mundo';

export function opcoesCookieSessao() {
  return {
    httpOnly: true,
    secure: ambiente.producao,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: APP.diasDeSessao * 24 * 3600,
  };
}
