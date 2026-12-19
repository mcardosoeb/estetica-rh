import { aReceber, semFinalizar } from '@/servidor/agenda';
import { contexto, rota } from '@/servidor/api';

/** O que ficou para trás: atendimentos sem finalizar (dias anteriores) e pagamentos a receber. */
export async function GET() {
  return rota(async () => {
    const ctx = await contexto();
    return { semFinalizar: semFinalizar(ctx.db, ctx.agora), aReceber: aReceber(ctx.db) };
  });
}
