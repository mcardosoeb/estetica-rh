/**
 * Duração sugerida por cliente. Regra simples, sem IA:
 *  1. tempo salvo para a cliente e o(s) procedimento(s) (ela escolheu "Lembrar",
 *     ou o app guardou porque a cliente foi mais rápida que o previsto);
 *  2. mediana dos últimos 5 tempos reais válidos, se houver pelo menos 3,
 *     arredondada para cima de 5 em 5;
 *  3. tempo médio do procedimento (soma, se forem vários).
 * O salvo nunca aumenta sozinho: se os tempos reais passarem do salvo, o app pergunta.
 */
import { primeiroNome } from './texto';

export type FonteDuracao = 'salvo' | 'mais_rapido' | 'mediana' | 'normal' | 'soma';

export interface TempoSalvo {
  minutos: number;
  origem: 'manual' | 'mais_rapido';
}

export interface Sugestao {
  minutos: number;
  motivo: string;
  fonte: FonteDuracao;
}

/** Chave estável para um conjunto de procedimentos (ordem não importa). */
export function chaveProcedimentos(ids: string[]): string {
  return [...new Set(ids)].sort().join('+');
}

/** Para cima, de 5 em 5, nunca menos de 5. */
export function arredondar5(min: number): number {
  return Math.max(5, Math.ceil(Math.round(min * 10) / 10 / 5) * 5);
}

export function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}

export interface EntradaSugestao {
  nomeCliente?: string | null;
  /** Tempo médio de cada procedimento escolhido. */
  tempos: number[];
  /** Nome do procedimento (para o texto do motivo, quando é um só). */
  nomeProcedimento?: string;
  salvo?: TempoSalvo | null;
  /** Tempos reais válidos desta cliente com este(s) procedimento(s), do mais recente ao mais antigo. */
  reais: number[];
}

export function sugerirDuracao(e: EntradaSugestao): Sugestao {
  const nome = e.nomeCliente ? primeiroNome(e.nomeCliente) : null;
  if (e.salvo && nome) {
    if (e.salvo.origem === 'mais_rapido') {
      return { minutos: e.salvo.minutos, fonte: 'mais_rapido', motivo: `${nome} levou ${e.salvo.minutos} min da última vez` };
    }
    return { minutos: e.salvo.minutos, fonte: 'salvo', motivo: `Tempo salvo para ${nome}` };
  }
  const ultimos = e.reais.slice(0, 5);
  if (nome && ultimos.length >= 3) {
    const m = arredondar5(mediana(ultimos));
    return { minutos: m, fonte: 'mediana', motivo: `${nome} costuma levar ${m} min` };
  }
  const total = e.tempos.reduce((t, x) => t + x, 0);
  if (e.tempos.length > 1) return { minutos: arredondar5(total), fonte: 'soma', motivo: 'Soma dos tempos dos procedimentos' };
  return { minutos: arredondar5(total), fonte: 'normal', motivo: e.nomeProcedimento ? `Tempo médio de ${e.nomeProcedimento}` : 'Tempo médio' };
}

/**
 * Uma medição é plausível quando não é absurda para o que estava previsto.
 * Ex.: um atendimento de 5 min aberto por 3 h, ou 1 min para uma limpeza de pele, não ensinam nada.
 */
export function medicaoPlausivel(previsto: number, real: number): boolean {
  if (!(real > 0) || !(previsto > 0)) return false;
  const minimo = Math.max(2, previsto * 0.4);
  const maximo = Math.max(previsto * 3, previsto + 20);
  return real >= minimo && real <= maximo;
}

export interface AvaliacaoFim {
  /** Entra no aprendizado? */
  valida: boolean;
  /** Minutos reais arredondados para cima de 5. */
  realArredondado: number;
  /** Foi mais rápida que o esperado: o app lembra este tempo (vem marcado). */
  lembrarMaisRapido: number | null;
  /** Os últimos tempos passaram do salvo: o app pergunta se atualiza (vem desmarcado). */
  perguntarAtualizar: number | null;
}

export interface EntradaFim {
  /** Duração marcada na agenda. */
  marcado: number;
  /** Duração que o app sugeriu ao marcar (se souber). */
  sugerido?: number | null;
  /** Minutos reais, do Iniciar ao Finalizar. */
  real: number;
  salvo?: TempoSalvo | null;
  /** Tempos reais válidos anteriores (mais recente primeiro), sem o de agora. */
  anteriores: number[];
}

export function avaliarFim(e: EntradaFim): AvaliacaoFim {
  const esperado = Math.min(e.marcado, e.sugerido ?? e.marcado);
  const valida = medicaoPlausivel(esperado, e.real);
  const realArredondado = arredondar5(e.real);
  let lembrarMaisRapido: number | null = null;
  let perguntarAtualizar: number | null = null;
  if (valida) {
    const referencia = e.salvo ? Math.min(e.salvo.minutos, esperado) : esperado;
    if (realArredondado < referencia) {
      lembrarMaisRapido = realArredondado;
    } else if (e.salvo) {
      const ultimos3 = [e.real, ...e.anteriores].slice(0, 3);
      if (ultimos3.length === 3 && ultimos3.every(x => arredondar5(x) >= e.salvo!.minutos + 10)) {
        perguntarAtualizar = arredondar5(mediana(ultimos3));
      }
    }
  }
  return { valida, realArredondado, lembrarMaisRapido, perguntarAtualizar };
}

/** Durações rápidas para os botões: a sugerida, o tempo médio e vizinhos de 5 em 5. */
export function duracoesRapidas(sugerida: number, tempoMedio: number): number[] {
  const set = new Set<number>([sugerida, tempoMedio]);
  for (const base of [tempoMedio]) {
    if (base - 5 >= 5) set.add(base - 5);
    set.add(base + 5);
    set.add(base + 10);
  }
  return [...set].filter(x => x >= 5).sort((a, b) => a - b).slice(0, 5);
}
