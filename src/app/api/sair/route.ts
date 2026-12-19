import { cookies } from 'next/headers';
import { z } from 'zod';
import { lerCorpo, rota } from '@/servidor/api';
import { bancoDoSistema } from '@/servidor/banco';
import { COOKIE_MUNDO, COOKIE_SESSAO, encerrarSessao } from '@/servidor/sessao';

/** Sair: encerra a sessão deste aparelho. */
export async function POST(req: Request) {
  return rota(async () => {
    await lerCorpo(req, z.object({}));
    const jar = await cookies();
    encerrarSessao(bancoDoSistema(), jar.get(COOKIE_SESSAO)?.value);
    jar.delete(COOKIE_SESSAO);
    jar.delete(COOKIE_MUNDO);
    return { ok: true };
  });
}
