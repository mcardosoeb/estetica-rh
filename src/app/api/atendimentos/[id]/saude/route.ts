import { contexto, rota } from '@/servidor/api';
import { saudeDoAtendimento } from '@/servidor/evolucao';
import { idDaRota } from '@/servidor/parametros';

/** Alertas da ficha para os procedimentos deste atendimento, "mudou algo?", registro da sessão e cuidados. */
export async function GET(_req: Request, rotaCtx: { params: Promise<{ id: string }> }) {
  return rota(async () => {
    const ctx = await contexto();
    return saudeDoAtendimento(ctx.db, await idDaRota(rotaCtx), ctx.agora);
  });
}
