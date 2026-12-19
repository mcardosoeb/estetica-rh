import { contexto, rota } from '@/servidor/api';
import { listarAgendasDoMundo } from '@/servidor/google/painel';

/** Agendas da conta conectada em que ela é dona (só nelas o app pode gravar). */
export async function GET() {
  return rota(async () => listarAgendasDoMundo(await contexto()));
}
