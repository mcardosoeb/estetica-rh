import { dataValida } from '@/lib/tempo';
import { ErroAgenda } from './acoes';
import { idValido } from './ids';

/** Leitura segura dos parâmetros de endereço (?data=...). */
export function parametros(req: Request) {
  const p = new URL(req.url).searchParams;
  return {
    texto: (nome: string, max = 100) => (p.get(nome) ?? '').slice(0, max),
    data: (nome: string) => {
      const v = p.get(nome);
      if (!v) return null;
      if (!dataValida(v)) throw new ErroAgenda('entrada', 'Data inválida.');
      return v;
    },
    id: (nome: string) => {
      const v = p.get(nome);
      if (!v) return null;
      if (!idValido(v)) throw new ErroAgenda('entrada', 'Identificador inválido.');
      return v;
    },
    ids: (nome: string) => {
      const v = (p.get(nome) ?? '').split(',').filter(Boolean);
      if (v.length > 6 || !v.every(idValido)) throw new ErroAgenda('entrada', 'Identificador inválido.');
      return v;
    },
    numero: (nome: string) => {
      const v = p.get(nome);
      if (v == null || v === '') return null;
      const n = Number(v);
      if (!Number.isFinite(n)) throw new ErroAgenda('entrada', 'Número inválido.');
      return Math.round(n);
    },
    sim: (nome: string) => p.get(nome) === '1',
  };
}

export async function idDaRota(ctx: { params: Promise<{ id: string }> }): Promise<string> {
  const { id } = await ctx.params;
  if (!idValido(id)) throw new ErroAgenda('nao_encontrado', 'Não encontrado.', 404);
  return id;
}
