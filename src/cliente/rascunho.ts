'use client';
/**
 * Rascunho da marcação em andamento. Fica guardado no aparelho por algumas horas:
 * se ela sair para responder a cliente no WhatsApp, a marcação continua de onde parou.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { HabitualDTO } from '@/lib/tipos';

export type PassoMarcar = 'cliente' | 'procedimento' | 'horario' | 'confirmar';

export interface ProcEscolhido {
  id: string;
  nome: string;
  preco: number;
  tempoMedio: number;
}

export interface Rascunho {
  passo: PassoMarcar;
  clienteId: string | null;
  clienteNome: string | null;
  /** O que ela costuma fazer (para o atalho "Como sempre"). */
  habitual: HabitualDTO | null;
  procs: ProcEscolhido[];
  /** "Só procurar horário" sem procedimento: só a duração. */
  soDuracao: boolean;
  duracao: number | null;
  /** Ela mexeu na duração (não é mais a sugerida). */
  duracaoAjustada: boolean;
  data: string | null;
  inicio: number | null;
  /** Começou por um espaço livre (dia e horário já escolhidos). */
  espaco: { data: string; inicio: number; fim: number } | null;
  /** Remarcar um atendimento existente. */
  editId: string | null;
  /** Transformar um compromisso do Google em atendimento. */
  googleId: string | null;
  googleTitulo: string | null;
  lembrar: boolean;
  /** Agendar o retorno: o atalho do topo é o procedimento de agora, não "como sempre". */
  retorno?: boolean;
  /** id do atendimento, criado no aparelho (repetir o pedido não duplica). */
  idNovo: string;
  criadoEm: number;
}

export function novoIdLocal(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

export function rascunhoVazio(parcial: Partial<Rascunho> = {}): Rascunho {
  return {
    passo: 'cliente',
    clienteId: null,
    clienteNome: null,
    habitual: null,
    procs: [],
    soDuracao: false,
    duracao: null,
    duracaoAjustada: false,
    data: null,
    inicio: null,
    espaco: null,
    editId: null,
    googleId: null,
    googleTitulo: null,
    lembrar: false,
    idNovo: novoIdLocal(),
    criadoEm: Date.now(),
    ...parcial,
  };
}

/**
 * Retorno: um novo horário para a mesma cliente (continuidade do tratamento).
 * Começa na escolha do procedimento (o retorno pode ser para outro), com o de agora como atalho no topo.
 */
export function rascunhoRetorno(
  a: { clienteId: string; cliente: string; procedimentos: { id: string; nome: string }[]; rotulo: string; chave: string; inicio: number; fim: number; duracaoSugerida: number | null },
): Rascunho {
  const atalho: HabitualDTO | null = a.procedimentos.length
    ? { chave: a.chave, procedimentos: a.procedimentos, rotulo: a.rotulo, minutos: a.duracaoSugerida ?? a.fim - a.inicio, motivo: 'O mesmo de agora.', fonte: 'normal' }
    : null;
  return rascunhoVazio({ clienteId: a.clienteId, clienteNome: a.cliente, habitual: atalho, retorno: true, passo: 'procedimento' });
}

/* ------------------------------------------------------------------ guardado no aparelho */

const CHAVE = 'encaixe:rascunho';
const VALIDADE_MS = 6 * 3600000;
let lido = false;
let atual: Rascunho | null = null;
const ouvintes = new Set<() => void>();

function ler(): Rascunho | null {
  if (lido) return atual;
  lido = true;
  try {
    const bruto = localStorage.getItem(CHAVE);
    const r = bruto ? (JSON.parse(bruto) as Rascunho) : null;
    if (r && Date.now() - r.criadoEm < VALIDADE_MS) atual = r;
    else if (r) localStorage.removeItem(CHAVE);
  } catch {
    atual = null;
  }
  return atual;
}

function gravar(r: Rascunho | null) {
  atual = r;
  lido = true;
  try {
    if (r) localStorage.setItem(CHAVE, JSON.stringify(r));
    else localStorage.removeItem(CHAVE);
  } catch {
    /* aparelho sem espaço: o rascunho vale só nesta sessão */
  }
  for (const f of ouvintes) f();
}

function assinar(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}

export type MudarRascunho = (r: Rascunho | null | ((r: Rascunho | null) => Rascunho | null)) => void;

export function useRascunho(): [Rascunho | null, MudarRascunho] {
  const r = useSyncExternalStore(assinar, ler, () => null);
  const mudar = useCallback<MudarRascunho>(novo => gravar(typeof novo === 'function' ? novo(ler()) : novo), []);
  return [r, mudar];
}
