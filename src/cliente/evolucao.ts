'use client';
/** Evolução da cliente no aparelho: reduzir e enviar fotos, assinatura e as ações da API. */
import { ErroApi, pedir } from './api';

export const urlFoto = (id: string, mini = false) => `/api/fotos/${id}${mini ? '?tam=mini' : ''}`;

/** Ações de /api/evolucao. */
export function acaoEvolucao<T = { ok: true }>(corpo: Record<string, unknown> & { acao: string }): Promise<T> {
  return pedir<T>('/api/evolucao', { metodo: 'POST', corpo });
}

function paraBlob(canvas: HTMLCanvasElement, qualidade: number): Promise<Blob> {
  return new Promise((ok, falha) => canvas.toBlob(b => (b ? ok(b) : falha(new Error('foto'))), 'image/jpeg', qualidade));
}

function desenharReduzido(fonte: CanvasImageSource, w: number, h: number, maior: number): HTMLCanvasElement {
  const escala = Math.min(1, maior / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * escala);
  c.height = Math.round(h * escala);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(fonte, 0, 0, c.width, c.height);
  return c;
}

/** Foto pronta para enviar: grande (até 1600 px) e miniatura (até 360 px), em JPEG. */
export async function prepararFoto(fonte: CanvasImageSource, w: number, h: number) {
  const grande = desenharReduzido(fonte, w, h, 1600);
  const mini = desenharReduzido(grande, grande.width, grande.height, 360);
  return { imagem: await paraBlob(grande, 0.84), miniatura: await paraBlob(mini, 0.78), largura: grande.width, altura: grande.height };
}

/** Arquivo escolhido (galeria ou câmera do sistema) -> foto pronta. Respeita a rotação do celular. */
export async function prepararArquivo(arquivo: File) {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  try {
    return await prepararFoto(bmp, bmp.width, bmp.height);
  } finally {
    bmp.close();
  }
}

export async function enviarFoto(f: Awaited<ReturnType<typeof prepararFoto>>, dados: { clienteId: string; atendimentoId?: string | null; area: string }): Promise<string> {
  if (!navigator.onLine) throw new ErroApi('sem_rede', 'Sem internet. A foto precisa de conexão para ser guardada.', 0);
  const form = new FormData();
  form.set('imagem', f.imagem, 'foto.jpg');
  form.set('miniatura', f.miniatura, 'mini.jpg');
  form.set('clienteId', dados.clienteId);
  if (dados.atendimentoId) form.set('atendimentoId', dados.atendimentoId);
  form.set('area', dados.area);
  form.set('largura', String(f.largura));
  form.set('altura', String(f.altura));
  const r = await fetch('/api/fotos', { method: 'POST', body: form, credentials: 'same-origin' });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new ErroApi(j?.erro?.codigo ?? 'erro', j?.erro?.mensagem ?? 'Não deu para guardar a foto. Tente de novo.', r.status);
  return j.id as string;
}

/** Assinatura do canvas -> base64 de um PNG pequeno (fundo branco). */
export function assinaturaBase64(canvas: HTMLCanvasElement): string {
  const c = document.createElement('canvas');
  const escala = Math.min(1, 640 / canvas.width);
  c.width = Math.round(canvas.width * escala);
  c.height = Math.round(canvas.height * escala);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/png').split(',')[1];
}
