import { salvarProcedimento } from '@/servidor/acoes';
import { listarProcedimentos } from '@/servidor/agenda';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { parametros } from '@/servidor/parametros';
import { esquemaProcedimento } from '@/servidor/validacao';

export async function GET(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    return { procedimentos: listarProcedimentos(ctx.db, ctx.agora, parametros(req).sim('todos')) };
  });
}

export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const p = await lerCorpo(req, esquemaProcedimento);
    const id = salvarProcedimento(ctx.db, p, ctx.agora);
    return { id, procedimentos: listarProcedimentos(ctx.db, ctx.agora, true) };
  }, 201);
}
