import { ErroAgenda } from '@/servidor/acoes';
import { lerCorpo, rota } from '@/servidor/api';
import { paginaConvite, responderConvite } from '@/servidor/evolucao';
import { registrar } from '@/servidor/log';
import { contextoPublico, limitarPorEndereco } from '@/servidor/publicoApi';
import { esquemaFichaPublica } from '@/servidor/validacao';

type Ctx = { params: Promise<{ mundo: string; token: string }> };

/** Ficha de saúde preenchida pela própria cliente (link enviado pela Rafaela ou oferecido depois de marcar). */
export async function GET(_req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const c = await contextoPublico(rotaCtx);
    const { token } = await rotaCtx.params;
    return paginaConvite(c.db, token, c.agora);
  });
}

export async function POST(req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const c = await contextoPublico(rotaCtx);
    const { token } = await rotaCtx.params;
    const corpo = await lerCorpo(req, esquemaFichaPublica);
    if (corpo.site) throw new ErroAgenda('entrada', 'Confira os dados enviados.');
    limitarPorEndereco(req, 10, 10 * 60_000, 'ficha');
    responderConvite(c.db, token, corpo.ficha, c.agora);
    registrar('ficha:cliente', { mundo: c.mundo });
    return { ok: true };
  });
}
