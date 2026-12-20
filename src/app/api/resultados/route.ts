import { contexto, rota } from '@/servidor/api';
import { parametros } from '@/servidor/parametros';
import { resultados } from '@/servidor/resultados';
import type { ModoPeriodo } from '@/lib/tipos';

const MODOS: ModoPeriodo[] = ['semana', 'mes', 'periodo'];

/** Resultados de um período: ?modo=semana|mes|periodo&ref=AAAA-MM-DD (&ate=AAAA-MM-DD no período livre). */
export async function GET(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const p = parametros(req);
    const modo = MODOS.find(m => m === p.texto('modo', 10)) ?? 'mes';
    return resultados(ctx.db, ctx.agora, { modo, referencia: p.data('ref'), ate: p.data('ate') });
  });
}
