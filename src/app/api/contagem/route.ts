import { contexto, rota } from '@/servidor/api';
import { contagemMes } from '@/servidor/operacoes';
import { parametros } from '@/servidor/parametros';

/** Atendimentos por dia do mês: ?ref=AAAA-MM-DD (qualquer dia do mês). */
export async function GET(req: Request) {
  return rota(async () => contagemMes(await contexto(), parametros(req).data('ref')));
}
