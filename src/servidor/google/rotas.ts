/**
 * Peças comuns das rotas do Google: redirecionar para uma página do app e o cookie que liga
 * o retorno do Google ao mesmo navegador que começou (proteção contra login forjado).
 */
import { NextResponse } from 'next/server';
import { ambiente } from '../ambiente';
import { urlBase } from './oauth';

export const COOKIE_ESTADO = 'oauth_estado';

export function irPara(req: Request, caminho: string): NextResponse {
  return NextResponse.redirect(new URL(caminho, urlBase(req)), 303);
}

export function opcoesCookieEstado() {
  return { httpOnly: true, secure: ambiente.producao, sameSite: 'lax' as const, path: '/api/google', maxAge: 600 };
}
