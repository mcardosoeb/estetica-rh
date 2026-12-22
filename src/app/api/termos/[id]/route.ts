import { ErroAgenda } from '@/servidor/acoes';
import { contexto, rota } from '@/servidor/api';
import { lerTermo } from '@/servidor/evolucao';
import { idDaRota } from '@/servidor/parametros';

/** Um termo assinado: o texto como foi assinado. */
export async function GET(_req: Request, rotaCtx: { params: Promise<{ id: string }> }) {
  return rota(async () => {
    const ctx = await contexto();
    const t = lerTermo(ctx.db, await idDaRota(rotaCtx));
    if (!t) throw new ErroAgenda('nao_encontrado', 'Termo não encontrado.', 404);
    return t;
  });
}
