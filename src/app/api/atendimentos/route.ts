import { contexto, lerCorpo, rota } from '@/servidor/api';
import { depoisDeMudar } from '@/servidor/google/sincronizar';
import { marcar } from '@/servidor/operacoes';
import { esquemaNovoAtendimento } from '@/servidor/validacao';

/** Marcar. O id vem do aparelho: se o pedido for repetido (internet ruim), não duplica. */
export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const r = marcar(ctx, await lerCorpo(req, esquemaNovoAtendimento));
    if (r.atendimento) depoisDeMudar(ctx.mundo);
    return r;
  });
}
