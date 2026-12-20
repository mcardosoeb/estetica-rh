import { cookies } from 'next/headers';
import type { Mundo } from '@/lib/tipos';
import { bancoDoMundo, bancoDoSistema } from '@/servidor/banco';
import { iguais } from '@/servidor/cripto';
import { registrar, registrarErro } from '@/servidor/log';
import { ErroReconectar } from '@/servidor/google/api';
import { lerConexao } from '@/servidor/google/conexao';
import { aposDesconectar } from '@/servidor/google/escolha';
import { consumirEstado, enderecoDeRetorno, salvarConexao, temEscoposDaAgenda, trocarCodigo } from '@/servidor/google/oauth';
import { COOKIE_ESTADO, irPara, opcoesCookieEstado } from '@/servidor/google/rotas';
import { agoraReal } from '@/servidor/relogio';
import { COOKIE_MUNDO, COOKIE_SESSAO, criarSessao, emailAutorizado, lerSessao, opcoesCookieSessao } from '@/servidor/sessao';

/** Volta do Google (login ou conexão da agenda). */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const jar = await cookies();
  const cookieEstado = jar.get(COOKIE_ESTADO)?.value ?? '';
  const estado = p.get('state') ?? '';
  const sis = bancoDoSistema();
  const agora = agoraReal();

  // o retorno precisa vir do mesmo navegador que começou, e o estado vale uma vez só
  const guardado = estado && cookieEstado && iguais(estado, cookieEstado) ? consumirEstado(sis, estado, agora) : null;
  const sair = (caminho: string) => {
    const r = irPara(req, caminho);
    r.cookies.set(COOKIE_ESTADO, '', { ...opcoesCookieEstado(), maxAge: 0 });
    return r;
  };
  if (!guardado) return sair('/entrar?erro=expirado');
  const conectar = guardado.proposito.startsWith('conectar:');
  const voltar = (motivo: string) => sair(conectar ? `/ajustes/google?google=${motivo}` : `/entrar?erro=${motivo}`);
  if (p.get('error')) return voltar('cancelado');
  const codigo = p.get('code');
  if (!codigo || codigo.length > 2000) return voltar('google');

  try {
    const t = await trocarCodigo(codigo, guardado.verificador, enderecoDeRetorno(req), agora);
    if (!conectar) {
      if (!t.identidade.emailVerificado || !emailAutorizado(t.identidade.email)) {
        registrar('login:recusado');
        return voltar('nao_autorizado');
      }
      const token = criarSessao(sis, t.identidade.email, agora);
      const r = sair('/');
      r.cookies.set(COOKIE_SESSAO, token, opcoesCookieSessao());
      r.cookies.set(COOKIE_MUNDO, guardado.proposito === 'entrar:demo' ? 'demo' : 'real', opcoesCookieSessao());
      registrar('login:ok');
      return r;
    }
    // conectar a agenda: só com login válido e todas as permissões marcadas
    const mundo = guardado.proposito.slice('conectar:'.length) as Mundo;
    if (!lerSessao(sis, jar.get(COOKIE_SESSAO)?.value, agora)) return sair('/entrar?erro=login_google');
    if (!temEscoposDaAgenda(t.escopos)) return voltar('permissao');
    if (!t.refresh_token) return voltar('google');
    const anterior = lerConexao(mundo, sis);
    if (anterior && anterior.email !== t.identidade.email) aposDesconectar(bancoDoMundo(mundo), anterior.calendario_id);
    salvarConexao(sis, mundo, {
      email: t.identidade.email, refresh: t.refresh_token, access: t.access_token, expiraMs: agora + t.expires_in * 1000, escopos: t.escopos,
    }, agora);
    registrar('google:conectado', { mundo });
    return voltar('conectado');
  } catch (e) {
    if (!(e instanceof ErroReconectar)) registrarErro('google:retorno', e);
    return voltar('google');
  }
}
