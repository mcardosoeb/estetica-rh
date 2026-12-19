import { googleConfigurado } from '@/servidor/ambiente';
import { bancoDoSistema } from '@/servidor/banco';
import { registrarErro } from '@/servidor/log';
import { enderecoDeRetorno, iniciarAutorizacao } from '@/servidor/google/oauth';
import { COOKIE_ESTADO, irPara, opcoesCookieEstado } from '@/servidor/google/rotas';
import { agoraReal } from '@/servidor/relogio';
import { NextResponse } from 'next/server';

/** "Entrar com Google": vai para o Google pedindo só o e-mail. ?para=demo volta para a demonstração. */
export async function GET(req: Request) {
  if (!googleConfigurado()) return irPara(req, '/entrar?erro=sem_google');
  try {
    const paraDemo = new URL(req.url).searchParams.get('para') === 'demo';
    const { url, estado } = iniciarAutorizacao(bancoDoSistema(), paraDemo ? 'entrar:demo' : 'entrar', enderecoDeRetorno(req), agoraReal());
    const r = NextResponse.redirect(url, 303);
    r.cookies.set(COOKIE_ESTADO, estado, opcoesCookieEstado());
    return r;
  } catch (e) {
    registrarErro('google:entrar', e);
    return irPara(req, '/entrar?erro=google');
  }
}
