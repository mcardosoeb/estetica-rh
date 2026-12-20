import { z } from 'zod';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { marcarVistos } from '@/servidor/publico';
import { zId } from '@/servidor/validacao';

/** Ela viu os horários marcados pelo link (sem ids: todos). */
export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const { ids } = await lerCorpo(req, z.object({ ids: z.array(zId).max(50).optional() }));
    marcarVistos(ctx.db, ids);
    return { ok: true };
  });
}
