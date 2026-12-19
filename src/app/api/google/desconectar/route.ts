import { z } from 'zod';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { desconectarDoMundo } from '@/servidor/google/painel';

/** Desconectar: o Google revoga o acesso e os tokens daqui são apagados. Nenhum evento é apagado. */
export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    await lerCorpo(req, z.object({}));
    return desconectarDoMundo(ctx);
  });
}
