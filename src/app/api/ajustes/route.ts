import { gravarExpediente, intervaloEntre, lerExpediente } from '@/servidor/agenda';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { gravarConfig } from '@/servidor/banco';
import { esquemaAjustes } from '@/servidor/validacao';

export async function GET() {
  return rota(async () => {
    const ctx = await contexto();
    return { expediente: lerExpediente(ctx.db), intervaloEntre: intervaloEntre(ctx.db) };
  });
}

export async function PATCH(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const a = await lerCorpo(req, esquemaAjustes);
    if (a.expediente) {
      const atual = lerExpediente(ctx.db);
      for (const [dia, valor] of Object.entries(a.expediente)) atual[Number(dia)] = valor ?? null;
      gravarExpediente(ctx.db, atual);
    }
    if (a.intervaloEntre !== undefined) gravarConfig(ctx.db, 'intervalo_entre', String(a.intervaloEntre));
    return { expediente: lerExpediente(ctx.db), intervaloEntre: intervaloEntre(ctx.db) };
  });
}
