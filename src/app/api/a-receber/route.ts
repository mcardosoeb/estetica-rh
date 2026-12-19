import { aReceber } from '@/servidor/agenda';
import { contexto, rota } from '@/servidor/api';

export async function GET() {
  return rota(async () => ({ itens: aReceber((await contexto()).db) }));
}
