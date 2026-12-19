import { ErroAgenda } from '@/servidor/acoes';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { esperarRodada } from '@/servidor/google/sincronizar';
import { recriarDemo } from '@/servidor/relogio';
import { esquemaReiniciar } from '@/servidor/validacao';

/** Recria só o banco da demonstração. Não toca em dados reais nem em eventos do Google. */
export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    if (ctx.mundo !== 'demo') throw new ErroAgenda('mundo', 'Só a demonstração pode ser reiniciada.', 409);
    const { tipo } = await lerCorpo(req, esquemaReiniciar);
    await esperarRodada('demo'); // uma sincronização no meio não grava num banco que vai sumir
    recriarDemo(tipo);
    return { ok: true };
  });
}
