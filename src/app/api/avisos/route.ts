import { z } from 'zod';
import { contexto, lerCorpo, rota } from '@/servidor/api';

/** Marca avisos como lidos. */
export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const { ids } = await lerCorpo(req, z.object({ ids: z.array(z.number().int().positive()).max(50) }));
    const st = ctx.db.prepare('UPDATE avisos SET lido = 1 WHERE id = ?');
    for (const id of ids) st.run(id);
    return { ok: true };
  });
}
