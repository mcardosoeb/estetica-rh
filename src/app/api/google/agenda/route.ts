import { z } from 'zod';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { escolherAgendaDoMundo } from '@/servidor/google/painel';

/** Escolher (ou trocar) a agenda. */
export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const { id } = await lerCorpo(req, z.object({ id: z.string().min(1).max(300) }));
    return escolherAgendaDoMundo(ctx, id);
  });
}
