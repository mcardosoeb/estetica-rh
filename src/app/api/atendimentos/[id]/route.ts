import { contexto, lerCorpo, rota } from '@/servidor/api';
import { depoisDeMudar } from '@/servidor/google/sincronizar';
import { agir, detalhe } from '@/servidor/operacoes';
import { idDaRota, parametros } from '@/servidor/parametros';
import { esquemaAcao } from '@/servidor/validacao';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const p = parametros(req);
    return detalhe(await contexto(), await idDaRota(rotaCtx), { realInicio: p.numero('real_inicio'), realFim: p.numero('real_fim') });
  });
}

/** Iniciar, finalizar, faltou, cancelar, remarcar, corrigir horários, receber, observação e desfazer. */
export async function PATCH(req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const ctx = await contexto();
    const r = agir(ctx, await idDaRota(rotaCtx), await lerCorpo(req, esquemaAcao));
    depoisDeMudar(ctx.mundo);
    return r;
  });
}
