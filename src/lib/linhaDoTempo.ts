/**
 * Linha do tempo proporcional com altura mínima de toque.
 * Cada trecho do dia ocupa altura proporcional ao tempo (px por minuto), mas nenhum
 * atendimento fica menor que a área mínima de toque: um de 5 min continua legível ao lado de um de 30.
 * Trechos vazios que já passaram encolhem; espaços livres futuros viram botões de marcar.
 */
import type { Intervalo } from './horarios';

export interface ItemLinha {
  id: string;
  tipo: 'atendimento' | 'compromisso' | 'almoco';
  inicio: number;
  fim: number;
}

export interface Posicionado<T> {
  item: T;
  top: number;
  altura: number;
  col: number;
  cols: number;
}

export type Segmento<T> =
  | { tipo: 'grupo'; inicio: number; fim: number; y: number; h: number; itens: Posicionado<T>[] }
  | { tipo: 'vazio'; inicio: number; fim: number; y: number; h: number; futuro: boolean; livre: Intervalo | null };

export interface Linha<T> {
  segmentos: Segmento<T>[];
  altura: number;
  horas: { min: number; y: number }[];
  agoraY: number | null;
  yDe: (min: number) => number;
}

export interface OpcoesLinha<T> {
  itens: T[];
  de: number;
  ate: number;
  /** Minuto atual; use -Infinity para dias futuros e Infinity para dias passados. */
  agora: number;
  /** Espaços onde dá para marcar (já sem almoço, compromissos e folgas). */
  livres: Intervalo[];
  px: number;
  minH: number;
  livreMinH: number;
  almocoH: number;
  passadoH: number;
}

export function montarLinha<T extends ItemLinha>(o: OpcoesLinha<T>): Linha<T> {
  const de = o.de;
  const itens = o.itens.filter(x => x.fim > de && x.inicio < Math.max(o.ate, x.fim)).slice()
    .sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);

  type Grupo = { tipo: 'grupo'; inicio: number; fim: number; itens: T[] };
  const grupos: Grupo[] = [];
  for (const it of itens) {
    const g = grupos[grupos.length - 1];
    if (g && it.inicio < g.fim) { g.itens.push(it); g.fim = Math.max(g.fim, it.fim); }
    else grupos.push({ tipo: 'grupo', inicio: it.inicio, fim: it.fim, itens: [it] });
  }

  const fimDia = Math.max(o.ate, grupos.length ? grupos[grupos.length - 1].fim : o.ate);
  type Bruto = { tipo: 'vazio'; inicio: number; fim: number } | Grupo;
  const brutos: Bruto[] = [];
  const vazio = (s: number, e: number) => {
    if (e <= s) return;
    if (s < o.agora && e > o.agora) {
      brutos.push({ tipo: 'vazio', inicio: s, fim: o.agora });
      brutos.push({ tipo: 'vazio', inicio: o.agora, fim: e });
    } else brutos.push({ tipo: 'vazio', inicio: s, fim: e });
  };
  let t = de;
  for (const g of grupos) {
    const inicio = Math.max(g.inicio, de);
    if (inicio > t) vazio(t, inicio);
    brutos.push({ ...g, inicio });
    t = Math.max(t, g.fim);
  }
  if (t < fimDia) vazio(t, fimDia);

  const segmentos: Segmento<T>[] = [];
  let y = 0;
  for (const b of brutos) {
    const d = b.fim - b.inicio;
    if (b.tipo === 'vazio') {
      const futuro = b.inicio >= o.agora;
      let livre: Intervalo | null = null;
      if (futuro) {
        let melhor = 0;
        for (const [ls, le] of o.livres) {
          const s = Math.max(ls, b.inicio), e = Math.min(le, b.fim);
          if (e - s > melhor) { melhor = e - s; livre = [s, e]; }
        }
      }
      const h = futuro ? (livre ? Math.max(o.livreMinH, d * o.px) : d * o.px) : Math.min(d * o.px, o.passadoH);
      segmentos.push({ tipo: 'vazio', inicio: b.inicio, fim: b.fim, y, h, futuro, livre });
      y += h;
      continue;
    }
    const alturaDe = (it: T, inicioSeg: number) =>
      it.tipo === 'almoco' ? o.almocoH : Math.max(o.minH, (it.fim - Math.max(it.inicio, inicioSeg)) * o.px);
    let pos: Posicionado<T>[];
    let h: number;
    if (b.itens.length === 1) {
      const it = b.itens[0];
      const altura = alturaDe(it, b.inicio);
      pos = [{ item: it, top: 0, altura, col: 0, cols: 1 }];
      h = altura;
    } else {
      pos = b.itens.map(it => ({ item: it, top: (Math.max(it.inicio, b.inicio) - b.inicio) * o.px, altura: alturaDe(it, b.inicio), col: 0, cols: 1 }));
      const fimColuna: number[] = [];
      for (const p of pos) {
        let c = fimColuna.findIndex(fim => fim <= p.top + 0.5);
        if (c === -1) { c = fimColuna.length; fimColuna.push(0); }
        fimColuna[c] = p.top + p.altura;
        p.col = c;
      }
      for (const p of pos) p.cols = fimColuna.length;
      h = Math.max(...pos.map(p => p.top + p.altura));
    }
    segmentos.push({ tipo: 'grupo', inicio: b.inicio, fim: b.fim, y, h, itens: pos });
    y += h;
  }

  const altura = y;
  const yDe = (min: number) => {
    if (min <= de) return 0;
    for (const s of segmentos) {
      if (min >= s.inicio && min <= s.fim) return s.y + (s.fim > s.inicio ? ((min - s.inicio) / (s.fim - s.inicio)) * s.h : 0);
    }
    return altura;
  };
  const horas: { min: number; y: number }[] = [];
  for (let m = Math.ceil(de / 60) * 60; m <= fimDia; m += 60) {
    const yy = yDe(m);
    const anterior = horas[horas.length - 1];
    if (!anterior || yy - anterior.y >= 22) horas.push({ min: m, y: yy });
  }
  const agoraY = Number.isFinite(o.agora) && o.agora >= de && o.agora <= fimDia ? yDe(o.agora) : null;
  return { segmentos, altura, horas, agoraY, yDe };
}
