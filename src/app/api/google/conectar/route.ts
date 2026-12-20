import { NextResponse } from 'next/server';
import { contexto } from '@/servidor/api';
import { googleConfigurado } from '@/servidor/ambiente';
import { bancoDoSistema } from '@/servidor/banco';
import { registrarErro } from '@/servidor/log';
import { lerConexao } from '@/servidor/google/conexao';
import { enderecoDeRetorno, iniciarAutorizacao } from '@/servidor/google/oauth';
import { COOKIE_ESTADO, irPara, opcoesCookieEstado } from '@/servidor/google/rotas';
import { agoraReal } from '@/servidor/relogio';

/**
 * "Conectar Google Agenda" do mundo atual. Exige login com e-mail autorizado, também na demonstração
 * (senão qualquer visitante da demonstração aberta poderia ligar uma conta).
 */
export async function GET(req: Request) {
  if (!googleConfigurado()) return irPara(req, '/ajustes/google?google=sem_google');
  try {
    const ctx = await contexto();
    if (!ctx.email) return irPara(req, '/entrar?erro=login_google');
    const sis = bancoDoSistema();
    const dica = lerConexao(ctx.mundo, sis)?.email ?? null;
    const { url, estado } = iniciarAutorizacao(sis, `conectar:${ctx.mundo}`, enderecoDeRetorno(req), agoraReal(), dica);
    const r = NextResponse.redirect(url, 303);
    r.cookies.set(COOKIE_ESTADO, estado, opcoesCookieEstado());
    return r;
  } catch (e) {
    registrarErro('google:conectar', e);
    return irPara(req, '/entrar?erro=login_google');
  }
}
