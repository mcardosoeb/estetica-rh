import { contexto, lerCorpo, rota } from '@/servidor/api';
import { salvarDespesa } from '@/servidor/despesas';
import { esquemaDespesa } from '@/servidor/validacao';

export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const d = await lerCorpo(req, esquemaDespesa);
    return { id: salvarDespesa(ctx.db, d, ctx.agora) };
  }, 201);
}
