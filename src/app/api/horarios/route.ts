import { contexto, rota } from '@/servidor/api';
import { horarios } from '@/servidor/operacoes';
import { parametros } from '@/servidor/parametros';

/** Espaços livres dos próximos dias (as sugestões de horário são calculadas no aparelho). */
export async function GET(req: Request) {
  return rota(async () => {
    const p = parametros(req);
    return horarios(await contexto(), { dias: p.numero('dias') ?? 7, ignorar: p.id('ignorar'), aPartir: p.data('a_partir'), data: p.data('data') });
  });
}
