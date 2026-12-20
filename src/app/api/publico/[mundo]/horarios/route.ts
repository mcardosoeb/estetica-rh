import { z } from 'zod';
import { rota } from '@/servidor/api';
import { horariosPublicos } from '@/servidor/publico';
import { contextoPublico } from '@/servidor/publicoApi';
import { zId } from '@/servidor/validacao';

type Ctx = { params: Promise<{ mundo: string }> };

/** Dias e horários em que a cliente pode começar, para os procedimentos escolhidos (?procs=id,id). */
export async function GET(req: Request, rotaCtx: Ctx) {
  return rota(async () => {
    const c = await contextoPublico(rotaCtx);
    const procs = z.array(zId).min(1).max(4).parse((new URL(req.url).searchParams.get('procs') ?? '').split(',').filter(Boolean));
    return horariosPublicos(c.db, c.mundo, c.agora, procs);
  });
}
