import { contexto, rota } from '@/servidor/api';
import { perguntasPos } from '@/servidor/evolucao';

/** Atendimentos de 2 dias atrás para perguntar "como ficou a pele?". */
export async function GET() {
  return rota(async () => {
    const ctx = await contexto();
    return { perguntas: perguntasPos(ctx.db, ctx.agora) };
  });
}
