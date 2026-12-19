import { salvarProcedimento } from '@/servidor/acoes';
import { listarProcedimentos } from '@/servidor/agenda';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { idDaRota } from '@/servidor/parametros';
import { esquemaProcedimento } from '@/servidor/validacao';

export async function PATCH(req: Request, rotaCtx: { params: Promise<{ id: string }> }) {
  return rota(async () => {
    const ctx = await contexto();
    const id = await idDaRota(rotaCtx);
    const p = await lerCorpo(req, esquemaProcedimento);
    salvarProcedimento(ctx.db, { ...p, id }, ctx.agora);
    return { id, procedimentos: listarProcedimentos(ctx.db, ctx.agora, true) };
  });
}
