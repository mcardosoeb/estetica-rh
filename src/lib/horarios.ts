/**
 * Horários livres e sugestões de horário. Tudo em minutos desde a meia-noite local de um dia.
 * Funções puras: usadas no servidor e no aparelho, e cobertas por testes.
 */
import { hh } from './tempo';
import { listaOu } from './texto';

export type Intervalo = [number, number];

export interface ExpedienteDia {
  abre: number;
  fecha: number;
  almoco: Intervalo | null;
}

/** Junta intervalos que se tocam ou se sobrepõem. */
export function mesclar(lista: Intervalo[]): Intervalo[] {
  const ordenados = lista.filter(([s, e]) => e > s).map(([s, e]) => [s, e] as Intervalo).sort((a, b) => a[0] - b[0]);
  const saida: Intervalo[] = [];
  for (const [s, e] of ordenados) {
    const ultimo = saida[saida.length - 1];
    if (ultimo && s <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], e);
    else saida.push([s, e]);
  }
  return saida;
}

/** base menos os intervalos de `tirar`. */
export function subtrair(base: Intervalo[], tirar: Intervalo[]): Intervalo[] {
  const tira = mesclar(tirar);
  const saida: Intervalo[] = [];
  for (const [bs, be] of mesclar(base)) {
    let inicio = bs;
    for (const [ts, te] of tira) {
      if (te <= inicio || ts >= be) continue;
      if (ts > inicio) saida.push([inicio, Math.min(ts, be)]);
      inicio = Math.max(inicio, te);
      if (inicio >= be) break;
    }
    if (inicio < be) saida.push([inicio, be]);
  }
  return saida;
}

export interface EntradaLivres {
  expediente: ExpedienteDia | null;
  /** Atendimentos que ocupam o horário (marcados, em atendimento, finalizados). */
  atendimentos: Intervalo[];
  /** Compromissos que ocupam o horário (Google Agenda "ocupado"). */
  bloqueios: Intervalo[];
  /** Folga entre um atendimento e outro, em minutos (padrão 0). */
  intervaloEntre: number;
  /** Para hoje: só a partir deste minuto (agora arredondado). */
  aPartirDe?: number | null;
  /** Menor tempo que faz sentido oferecer (o procedimento mais curto). */
  menor: number;
}

/** Espaços realmente livres para marcar: expediente menos almoço, atendimentos (com folga) e compromissos. */
export function livresDoDia(p: EntradaLivres): Intervalo[] {
  if (!p.expediente || p.expediente.fecha <= p.expediente.abre) return [];
  const ocupado: Intervalo[] = [...p.bloqueios];
  if (p.expediente.almoco) ocupado.push(p.expediente.almoco);
  for (const [s, e] of p.atendimentos) ocupado.push([s - p.intervaloEntre, e + p.intervaloEntre]);
  let livres = subtrair([[p.expediente.abre, p.expediente.fecha]], ocupado);
  if (p.aPartirDe != null) {
    const de = p.aPartirDe;
    livres = livres.map(([s, e]) => [Math.max(s, de), e] as Intervalo).filter(([s, e]) => e > s);
  }
  return livres.filter(([s, e]) => e - s >= Math.max(1, p.menor));
}

/** Primeiro minuto que ainda dá para oferecer hoje: agora + 5, arredondado para cima de 5 em 5. */
export function minutoMinimoHoje(agoraMin: number): number {
  return Math.ceil((agoraMin + 5) / 5) * 5;
}

export interface Candidato {
  inicio: number;
  pontos: number;
}

/**
 * Todos os inícios possíveis (de 5 em 5) com uma nota:
 * encostar em outro atendimento é bom (não sobra buraco), deixar sobra menor que o
 * procedimento mais curto é ruim (vira tempo perdido), hora cheia e meia hora são fáceis de falar.
 */
export function candidatos(livres: Intervalo[], duracao: number, menor: number): Candidato[] {
  const saida: Candidato[] = [];
  for (const [a, b] of livres) {
    const primeiro = Math.ceil(a / 5) * 5;
    for (let s = primeiro; s + duracao <= b; s += 5) {
      const antes = s - a;
      const depois = b - (s + duracao);
      let pontos = 0;
      if (antes === 0) pontos += 3;
      if (depois === 0) pontos += 3;
      if (antes > 0 && antes < menor) pontos -= 5;
      if (depois > 0 && depois < menor) pontos -= 5;
      if (s % 60 === 0) pontos += 2;
      else if (s % 30 === 0) pontos += 1.5;
      else if (s % 15 === 0) pontos += 0.5;
      saida.push({ inicio: s, pontos });
    }
  }
  return saida;
}

/** Três sugestões bem espalhadas pelo dia (manhã, meio, fim), escolhidas pela nota. */
export function sugerirTres(livres: Intervalo[], duracao: number, menor: number): number[] {
  const ordenados = [...candidatos(livres, duracao, menor)].sort((x, y) => y.pontos - x.pontos || x.inicio - y.inicio);
  const escolhidos: Candidato[] = [];
  for (const distancia of [90, 45, 30]) {
    for (const c of ordenados) {
      if (escolhidos.length >= 3) break;
      if (escolhidos.some(x => x.inicio === c.inicio)) continue;
      if (escolhidos.every(x => Math.abs(x.inicio - c.inicio) >= distancia)) escolhidos.push(c);
    }
    if (escolhidos.length >= 3) break;
  }
  return escolhidos.map(c => c.inicio).sort((a, b) => a - b);
}

/** Para "Outros horários": inícios de 15 em 15 em cada espaço livre, mais o início e o fim encostados. */
export function todosInicios(livres: Intervalo[], duracao: number): { livre: Intervalo; inicios: number[] }[] {
  const saida: { livre: Intervalo; inicios: number[] }[] = [];
  for (const [a, b] of livres) {
    const primeiro = Math.ceil(a / 5) * 5;
    if (b - primeiro < duracao) continue;
    const set = new Set<number>([primeiro]);
    for (let t = Math.ceil((primeiro + 1) / 15) * 15; t + duracao <= b; t += 15) set.add(t);
    const ultimo = Math.floor((b - duracao) / 5) * 5;
    if (ultimo > primeiro) set.add(ultimo);
    saida.push({ livre: [a, b], inicios: [...set].sort((x, y) => x - y) });
  }
  return saida;
}

/** "Tenho quinta às 9h, 13h30 ou 15h30. Qual fica melhor?" */
export function textoCopiar(fraseDoDia: string, inicios: number[]): string {
  if (!inicios.length) return '';
  const lista = listaOu(inicios.map(hh));
  return inicios.length === 1
    ? `Tenho ${fraseDoDia} às ${lista}. Pode ser?`
    : `Tenho ${fraseDoDia} às ${lista}. Qual fica melhor?`;
}

/** Um horário em cada dia: "Tenho segunda às 13h10, terça às 16h25 ou quarta às 9h. Qual fica melhor?" */
export function textoCopiarDias(itens: { frase: string; inicio: number }[]): string {
  if (!itens.length) return '';
  const lista = listaOu(itens.map(i => `${i.frase} às ${hh(i.inicio)}`));
  return itens.length === 1 ? `Tenho ${lista}. Pode ser?` : `Tenho ${lista}. Qual fica melhor?`;
}

/** Algum intervalo ocupado colide com [inicio, fim)? Devolve os que colidem. */
export function conflitos<T extends { inicio: number; fim: number }>(itens: T[], inicio: number, fim: number): T[] {
  return itens.filter(x => x.inicio < fim && x.fim > inicio);
}

/** Total de minutos livres em uma lista de intervalos. */
export function totalLivre(livres: Intervalo[]): number {
  return livres.reduce((t, [s, e]) => t + (e - s), 0);
}
