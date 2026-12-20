import { rota } from '@/servidor/api';
import { paginaPublica } from '@/servidor/publico';
import { contextoPublico } from '@/servidor/publicoApi';

type Ctx = { params: Promise<{ mundo: string }> };

/** Página pública: nome, contato e procedimentos que aparecem no link. */
export async function GET(_req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const c = await contextoPublico(rotaCtx);
    return paginaPublica(c.db, c.mundo, c.agora);
  });
}
