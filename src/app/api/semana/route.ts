import { contexto, rota } from '@/servidor/api';
import { semana } from '@/servidor/operacoes';
import { parametros } from '@/servidor/parametros';

export async function GET(req: Request) {
  return rota(async () => semana(await contexto(), parametros(req).data('inicio')));
}
