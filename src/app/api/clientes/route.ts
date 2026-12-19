import { criarCliente } from '@/servidor/acoes';
import { buscarClientes, clientesRecentes, todosClientes } from '@/servidor/agenda';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { parametros } from '@/servidor/parametros';
import { esquemaNovaCliente } from '@/servidor/validacao';

export async function GET(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const p = parametros(req);
    if (p.sim('recentes')) return { clientes: clientesRecentes(ctx.db, ctx.agora, 8) };
    if (p.sim('todas')) return { clientes: todosClientes(ctx.db) };
    return { clientes: buscarClientes(ctx.db, p.texto('q', 60)) };
  });
}

export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const c = await lerCorpo(req, esquemaNovaCliente);
    const id = criarCliente(ctx.db, c.nome, c.telefone ?? null, ctx.agora, c.id);
    return { id, nome: c.nome.trim() };
  }, 201);
}
