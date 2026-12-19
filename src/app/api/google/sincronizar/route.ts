import { z } from 'zod';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { sincronizarDoMundo } from '@/servidor/google/painel';

/** "Sincronizar agora" (também tenta de novo o que deu erro). */
export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    await lerCorpo(req, z.object({}));
    return sincronizarDoMundo(ctx);
  });
}
