/**
 * Configuração geral do app. O nome é provisório: troque aqui e ele muda em todo lugar
 * (título, PWA, telas). A marca é da esteticista e aparece só na logo.
 */
export const APP = {
  nome: 'Encaixe',
  marca: 'Rafaela Holsbach Estética',
  fuso: 'America/Sao_Paulo',
  /** Dias de sessão no aparelho antes de pedir login de novo. */
  diasDeSessao: 180,
} as const;

/** Expediente padrão (minutos desde a meia-noite). 0 = domingo. */
export const EXPEDIENTE_PADRAO: Record<number, { abre: number; fecha: number; almoco: [number, number] | null } | null> = {
  0: null,
  1: { abre: 9 * 60, fecha: 18 * 60, almoco: [12 * 60, 13 * 60] },
  2: { abre: 9 * 60, fecha: 18 * 60, almoco: [12 * 60, 13 * 60] },
  3: { abre: 9 * 60, fecha: 18 * 60, almoco: [12 * 60, 13 * 60] },
  4: { abre: 9 * 60, fecha: 18 * 60, almoco: [12 * 60, 13 * 60] },
  5: { abre: 9 * 60, fecha: 18 * 60, almoco: [12 * 60, 13 * 60] },
  6: { abre: 9 * 60, fecha: 13 * 60, almoco: null },
};
