import { contexto, rota } from '@/servidor/api';
import { dia } from '@/servidor/operacoes';
import { parametros } from '@/servidor/parametros';

export async function GET(req: Request) {
  return rota(async () => dia(await contexto(), parametros(req).data('data')));
}
