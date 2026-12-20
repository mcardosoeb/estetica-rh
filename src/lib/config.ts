/**
 * Configuração geral do app. O nome é o da estética: troque aqui e ele muda em todo lugar
 * (título, ícone da tela inicial, arquivos baixados, descrição dos eventos no Google).
 * "encaixe" segue só como prefixo interno (chaves no aparelho, cache, propriedades privadas
 * dos eventos no Google): não trocar, ou o app perde o que já guardou.
 */
export const APP = {
  nome: 'Rafaela Holsbach Estética',
  /** Rótulo do ícone na tela inicial (cabe pouco: uns 12 caracteres). */
  nomeCurto: 'R. Holsbach',
  /** Começo dos nomes de arquivos baixados (planilhas e cópia de segurança). */
  arquivo: 'rafaela-holsbach',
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
