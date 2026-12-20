import { lerCorpo, rota } from '@/servidor/api';
import { depoisDeMudar } from '@/servidor/google/sincronizar';
import { agendarPublico } from '@/servidor/publico';
import { contextoPublico, limitarPorEndereco } from '@/servidor/publicoApi';
import { esquemaAgendarPublico } from '@/servidor/validacao';

type Ctx = { params: Promise<{ mundo: string }> };

/** A cliente marca o próprio horário. Entra direto na agenda (e no Google Agenda dela, se estiver ligado). */
export async function POST(req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const c = await contextoPublico(rotaCtx);
    const corpo = await lerCorpo(req, esquemaAgendarPublico);
    limitarPorEndereco(req);
    const r = agendarPublico(c.db, c.mundo, c.agora, corpo);
    depoisDeMudar(c.mundo);
    return r;
  });
}
