import { contexto, lerCorpo, rota } from '@/servidor/api';
import { gravarAjustesLink, lerAjustesLink } from '@/servidor/publico';
import { esquemaLinkAjustes } from '@/servidor/validacao';

/** Ajustes do link de agendamento (só para quem entrou no app). */
export async function GET() {
  return rota(async () => {
    const ctx = await contexto();
    return lerAjustesLink(ctx.db, ctx.mundo);
  });
}

export async function PATCH(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    gravarAjustesLink(ctx.db, await lerCorpo(req, esquemaLinkAjustes));
    return lerAjustesLink(ctx.db, ctx.mundo);
  });
}
