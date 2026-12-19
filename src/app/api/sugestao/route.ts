import { contexto, rota } from '@/servidor/api';
import { sugestaoDuracao } from '@/servidor/agenda';
import { parametros } from '@/servidor/parametros';

/** Duração sugerida para cliente + procedimento(s), com o motivo. */
export async function GET(req: Request) {
  return rota(async () => {
    const p = parametros(req);
    const ctx = await contexto();
    return sugestaoDuracao(ctx.db, p.id('cliente'), p.ids('procs'));
  });
}
