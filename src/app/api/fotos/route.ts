import { ErroAgenda } from '@/servidor/acoes';
import { contexto, rota, verificarOrigem } from '@/servidor/api';
import { salvarFoto } from '@/servidor/evolucao';
import { idValido } from '@/servidor/ids';
import { registrar } from '@/servidor/log';

const MAX_IMAGEM = 4_000_000;
const MAX_MINI = 200_000;

/** Foto nova (formulário com a imagem e a miniatura, ambas JPEG, já reduzidas no aparelho). */
export async function POST(req: Request) {
  return rota(async () => {
    verificarOrigem(req);
    const tamanho = Number(req.headers.get('content-length') ?? 0);
    if (tamanho > MAX_IMAGEM + MAX_MINI + 10_000) throw new ErroAgenda('entrada', 'Foto grande demais.', 413);
    const ctx = await contexto();
    let form: FormData;
    try { form = await req.formData(); } catch { throw new ErroAgenda('entrada', 'Formato inválido.'); }
    const imagem = form.get('imagem'), miniatura = form.get('miniatura');
    const clienteId = String(form.get('clienteId') ?? ''), atendimentoId = String(form.get('atendimentoId') ?? '') || null;
    const area = String(form.get('area') ?? '');
    const largura = Number(form.get('largura')), altura = Number(form.get('altura'));
    if (!(imagem instanceof Blob) || !(miniatura instanceof Blob)) throw new ErroAgenda('entrada', 'Foto não recebida.');
    if (imagem.size > MAX_IMAGEM || miniatura.size > MAX_MINI) throw new ErroAgenda('entrada', 'Foto grande demais.', 413);
    if (!idValido(clienteId) || (atendimentoId && !idValido(atendimentoId)) || !/^[a-z_]{2,20}$/.test(area)) throw new ErroAgenda('entrada', 'Confira os dados enviados.');
    if (!(largura > 0 && largura <= 4000 && altura > 0 && altura <= 4000)) throw new ErroAgenda('entrada', 'Confira os dados enviados.');
    const id = salvarFoto(ctx.db, {
      clienteId, atendimentoId, area, largura, altura,
      imagem: Buffer.from(await imagem.arrayBuffer()), miniatura: Buffer.from(await miniatura.arrayBuffer()),
    }, ctx.agora);
    registrar('foto:nova', { mundo: ctx.mundo, bytes: imagem.size });
    return { id };
  }, 201);
}
