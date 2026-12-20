import { ErroAgenda } from '@/servidor/acoes';
import { contexto, rota, verificarOrigem } from '@/servidor/api';
import { restaurarCopia } from '@/servidor/dados';

const LIMITE = 50 * 1024 * 1024;

/** Restaura uma cópia de segurança (corpo = o arquivo .db). Só nos dados reais. */
export async function POST(req: Request) {
  return rota(async () => {
    verificarOrigem(req);
    const ctx = await contexto();
    if (Number(req.headers.get('content-length') ?? 0) > LIMITE) throw new ErroAgenda('copia', 'Arquivo grande demais para ser uma cópia do app.', 413);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length > LIMITE) throw new ErroAgenda('copia', 'Arquivo grande demais para ser uma cópia do app.', 413);
    return { ok: true, ...(await restaurarCopia(ctx.mundo, bytes, ctx.agora)) };
  });
}
