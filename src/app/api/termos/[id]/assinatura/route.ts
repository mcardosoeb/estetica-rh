import { ErroAgenda } from '@/servidor/acoes';
import { contexto, rota } from '@/servidor/api';
import { lerAssinatura } from '@/servidor/evolucao';
import { idDaRota } from '@/servidor/parametros';

export async function GET(_req: Request, rotaCtx: { params: Promise<{ id: string }> }) {
  return rota(async () => {
    const ctx = await contexto();
    const b = lerAssinatura(ctx.db, await idDaRota(rotaCtx));
    if (!b) throw new ErroAgenda('nao_encontrado', 'Assinatura não encontrada.', 404);
    return new Response(new Uint8Array(b), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  });
}
