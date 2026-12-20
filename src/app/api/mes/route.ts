import { contexto, rota } from '@/servidor/api';
import { mes } from '@/servidor/operacoes';
import { parametros } from '@/servidor/parametros';

/** Grade do mês: ?ref=AAAA-MM-DD (qualquer dia do mês). */
export async function GET(req: Request) {
  return rota(async () => mes(await contexto(), parametros(req).data('ref')));
}
