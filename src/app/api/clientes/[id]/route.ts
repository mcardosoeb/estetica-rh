import { editarCliente, ErroAgenda } from '@/servidor/acoes';
import { apagarTempo, gravarTempo, perfilCliente } from '@/servidor/agenda';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { idDaRota } from '@/servidor/parametros';
import { esquemaEditarCliente } from '@/servidor/validacao';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const ctx = await contexto();
    const c = perfilCliente(ctx.db, await idDaRota(rotaCtx));
    if (!c) throw new ErroAgenda('nao_encontrado', 'Essa cliente não existe mais.', 404);
    return c;
  });
}

export async function PATCH(req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const ctx = await contexto();
    const id = await idDaRota(rotaCtx);
    const e = await lerCorpo(req, esquemaEditarCliente);
    ctx.db.transaction(() => {
      if (e.nome !== undefined || e.telefone !== undefined || e.observacao !== undefined) editarCliente(ctx.db, id, e, ctx.agora);
      if (e.tempo) {
        if (e.tempo.minutos == null) apagarTempo(ctx.db, id, e.tempo.chave);
        else gravarTempo(ctx.db, id, e.tempo.chave, e.tempo.minutos, 'manual', ctx.agora);
      }
    })();
    return perfilCliente(ctx.db, id);
  });
}
