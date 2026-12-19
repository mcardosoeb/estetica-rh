import { contexto, rota } from '@/servidor/api';
import { estado } from '@/servidor/operacoes';

export async function GET() {
  return rota(async () => estado(await contexto()));
}
