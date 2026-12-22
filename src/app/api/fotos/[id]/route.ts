import { ErroAgenda } from '@/servidor/acoes';
import { contexto, rota } from '@/servidor/api';
import { lerImagem } from '@/servidor/evolucao';
import { idDaRota } from '@/servidor/parametros';

/** A imagem de uma foto (?tam=mini para a miniatura). Só para quem está logado no mundo dela. */
export async function GET(req: Request, rotaCtx: { params: Promise<{ id: string }> }) {
  return rota(async () => {
    const ctx = await contexto();
    const mini = new URL(req.url).searchParams.get('tam') === 'mini';
    const b = lerImagem(ctx.db, await idDaRota(rotaCtx), mini ? 'mini' : 'grande');
    if (!b) throw new ErroAgenda('nao_encontrado', 'Foto não encontrada.', 404);
    // particular: só este aparelho guarda; a foto nunca muda (id novo a cada foto)
    return new Response(new Uint8Array(b), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  });
}
