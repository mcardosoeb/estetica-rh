import { contexto, rota } from '@/servidor/api';
import { evolucaoDaCliente } from '@/servidor/evolucao';
import { idDaRota } from '@/servidor/parametros';

/** Tudo da evolução de uma cliente: ficha, alertas, fotos (sem as imagens), sessões, planos, notas da pele e termos. */
export async function GET(_req: Request, rotaCtx: { params: Promise<{ id: string }> }) {
  return rota(async () => {
    const ctx = await contexto();
    return evolucaoDaCliente(ctx.db, await idDaRota(rotaCtx), ctx.agora);
  });
}
