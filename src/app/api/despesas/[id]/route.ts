import { z } from 'zod';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { apagarDespesa, salvarDespesa } from '@/servidor/despesas';
import { idDaRota } from '@/servidor/parametros';
import { esquemaDespesa } from '@/servidor/validacao';

export async function PATCH(req: Request, rotaCtx: { params: Promise<{ id: string }> }) {
  return rota(async () => {
    const ctx = await contexto();
    const id = await idDaRota(rotaCtx);
    const d = await lerCorpo(req, esquemaDespesa);
    return { id: salvarDespesa(ctx.db, { ...d, id }, ctx.agora) };
  });
}

export async function DELETE(req: Request, rotaCtx: { params: Promise<{ id: string }> }) {
  return rota(async () => {
    const ctx = await contexto();
    const id = await idDaRota(rotaCtx);
    await lerCorpo(req, z.object({}));
    apagarDespesa(ctx.db, id);
    return { ok: true };
  });
}
