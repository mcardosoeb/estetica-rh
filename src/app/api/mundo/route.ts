import { cookies } from 'next/headers';
import { ErroAgenda } from '@/servidor/acoes';
import { lerCorpo, rota } from '@/servidor/api';
import { bancoDoSistema } from '@/servidor/banco';
import { agoraReal } from '@/servidor/relogio';
import { COOKIE_MUNDO, COOKIE_SESSAO, lerSessao, opcoesCookieSessao } from '@/servidor/sessao';
import { esquemaMundo } from '@/servidor/validacao';

/** Troca entre demonstração e dados reais (dados reais só com login). */
export async function POST(req: Request) {
  return rota(async () => {
    const { mundo } = await lerCorpo(req, esquemaMundo);
    const jar = await cookies();
    if (mundo === 'real' && !lerSessao(bancoDoSistema(), jar.get(COOKIE_SESSAO)?.value, agoraReal())) {
      throw new ErroAgenda('login', 'Entre com a conta Google para ver os dados reais.', 401);
    }
    jar.set(COOKIE_MUNDO, mundo, { ...opcoesCookieSessao(), httpOnly: true });
    return { mundo };
  });
}
