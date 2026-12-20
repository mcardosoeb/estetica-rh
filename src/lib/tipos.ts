/** Formatos que o servidor devolve para as telas. Minutos são sempre "desde a meia-noite local do dia". */
import type { ExpedienteDia, Intervalo } from './horarios';
import type { StatusAtendimento } from './dia';
import type { FonteDuracao } from './duracao';

export type Pagamento = 'pix' | 'dinheiro' | 'cartao' | 'depois';
export type SyncGoogle = 'local' | 'pendente' | 'ok' | 'erro';
export type Mundo = 'demo' | 'real';

export const NOMES_PAGAMENTO: Record<Pagamento, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão',
  depois: 'Pagar depois',
};

export interface ProcedimentoDTO {
  id: string;
  nome: string;
  preco: number;
  tempoMedio: number;
  ativo: boolean;
  usos: number;
}

export interface AtendimentoDTO {
  id: string;
  clienteId: string;
  cliente: string;
  telefone: string | null;
  procedimentos: { id: string; nome: string }[];
  rotulo: string;
  chave: string;
  data: string;
  inicio: number;
  fim: number;
  status: StatusAtendimento;
  realInicio: number | null;
  realFim: number | null;
  medicaoValida: boolean | null;
  preco: number;
  valor: number | null;
  pagamento: Pagamento | null;
  pago: boolean;
  duracaoSugerida: number | null;
  google: SyncGoogle;
  googleErro: string | null;
  convertido: boolean;
  observacao: string | null;
  /** 'link': a própria cliente marcou pela página de agendamento. */
  origem: 'app' | 'link';
}

export interface CompromissoDTO {
  id: string;
  titulo: string;
  inicio: number;
  fim: number;
  livre: boolean;
  recorrente: boolean;
}

export interface DiaInteiroDTO {
  id: string;
  titulo: string;
  livre: boolean;
}

export interface DiaDTO {
  data: string;
  nome: string;
  hoje: boolean;
  passado: boolean;
  expediente: ExpedienteDia | null;
  especial: string | null;
  atendimentos: AtendimentoDTO[];
  compromissos: CompromissoDTO[];
  diaInteiro: DiaInteiroDTO[];
  livres: Intervalo[];
  menor: number;
  agora: number;
  agoraMin: number | null;
}

export interface SemanaDTO {
  inicio: string;
  hoje: string;
  agora: number;
  dias: DiaDTO[];
}

/** Mês em grade, como no Google Agenda: semanas inteiras (segunda a domingo) que cobrem o mês. */
export interface MesDTO {
  /** Primeiro dia do mês (AAAA-MM-01). */
  mes: string;
  inicio: string;
  hoje: string;
  agora: number;
  dias: DiaDTO[];
}

export interface ContagemMesDTO {
  mes: string;
  hoje: string;
  /** data -> número de atendimentos (sem os cancelados) */
  dias: Record<string, number>;
}

export interface HabitualDTO {
  chave: string;
  procedimentos: { id: string; nome: string }[];
  rotulo: string;
  minutos: number;
  motivo: string;
  fonte: FonteDuracao;
}

export interface ClienteResumoDTO {
  id: string;
  nome: string;
  telefone: string | null;
  ultimo: string | null;
  habitual: HabitualDTO | null;
}

export interface TempoClienteDTO {
  chave: string;
  rotulo: string;
  minutos: number;
  origem: 'manual' | 'mais_rapido' | 'mediana';
  tempoMedio: number;
}

export interface ClienteDTO extends ClienteResumoDTO {
  observacao: string | null;
  tempos: TempoClienteDTO[];
  historico: AtendimentoDTO[];
  totais: { atendimentos: number; faltas: number; gasto: number; aReceber: number };
}

export interface SugestaoDTO {
  minutos: number;
  motivo: string;
  fonte: FonteDuracao;
  chave: string;
  tempoMedio: number;
}

export interface DiaLivreDTO {
  data: string;
  rotulo: string;
  frase: string;
  folga: boolean;
  expediente: ExpedienteDia | null;
  livres: Intervalo[];
  ocupados: { inicio: number; fim: number; quem: string }[];
  menor: number;
}

export interface GoogleEstadoDTO {
  configurado: boolean;
  conectado: boolean;
  email: string | null;
  calendario: string | null;
  estado: 'ok' | 'reconectar' | null;
  /** Problema da conexão para mostrar nos Ajustes (agenda que sumiu, autorização vencida). */
  erro: string | null;
  pendentes: number;
  comErro: number;
  ultimaSync: string | null;
  /** Muda quando a sincronização trouxe ou levou algo: a tela busca os dados de novo. */
  mudou: string | null;
  sincronizando: boolean;
}

export interface EstadoDTO {
  mundo: Mundo;
  nomeApp: string;
  usuario: string | null;
  demoSimulada: boolean;
  google: GoogleEstadoDTO;
  agora: number;
  avisos: { id: number; texto: string }[];
}

/* ------------------------------------------------------------------ resultados (computador) */

export type ModoPeriodo = 'semana' | 'mes' | 'periodo';

export interface PeriodoDTO {
  modo: ModoPeriodo;
  /** Período escolhido, inteiro (datas locais, inclusive). */
  de: string;
  ate: string;
  /** Até onde já passou: o menor entre `ate` e hoje. */
  ateContado: string;
  /** "Dezembro de 2026", "15 a 21 de dezembro". */
  rotulo: string;
  /** O período inclui hoje (as contas vão até agora). */
  emAndamento: boolean;
  /** Começa depois de hoje: ainda não há o que contar. */
  futuro: boolean;
  anterior: { de: string; ate: string; rotulo: string };
}

export interface GanhoProcedimentoDTO {
  id: string;
  nome: string;
  atendimentos: number;
  minutos: number;
  valor: number;
  /** Centavos por hora. */
  porHora: number;
  /** Quantos desses atendimentos tiveram o tempo real medido. */
  comTempoReal: number;
}

export interface CelulaGradeDTO {
  /** Dias desse tipo no período com expediente nessa parte do dia. */
  dias: number;
  disponivel: number;
  livre: number;
  /** Minutos livres por dia, em média. */
  media: number;
}

export interface LinhaGradeDTO {
  diaSemana: number;
  nome: string;
  manha: CelulaGradeDTO | null;
  tarde: CelulaGradeDTO | null;
}

export interface GrupoPrevistoDTO {
  chave: string;
  rotulo: string;
  medidos: number;
  /** Vezes em que levou mais que o marcado (com folga de alguns minutos). */
  passou: number;
  /** Real menos marcado, em minutos, em média (negativo = mais rápido). */
  diferencaMedia: number;
}

export interface ResultadosDTO {
  periodo: PeriodoDTO;
  /** Poucos atendimentos finalizados para tirar conclusões gerais. */
  poucosDados: boolean;
  /** Atendimentos que já passaram e ainda não foram finalizados (ficam fora das contas de dinheiro). */
  semFinalizar: number;
  dinheiro: {
    recebido: number;
    recebidoAnterior: number;
    aReceber: number;
    aReceberQtd: number;
  };
  atendimentos: { feitos: number; feitosAnterior: number; anteriorTemDados: boolean };
  tempo: {
    /** Expediente que já passou, sem almoço e sem compromissos. */
    disponivel: number;
    /** Espaços livres que passaram sem atendimento. */
    livre: number;
    /** Horário de faltas e cancelamentos que ficou vazio. */
    perdido: number;
    /** Tempo atendendo (real quando foi medido). */
    atendendo: number;
    grade: LinhaGradeDTO[];
    diasMaisLivres: { data: string; livre: number }[];
  };
  ganho: {
    /** Centavos por hora, considerando todos os atendimentos finalizados. */
    mediaHora: number | null;
    procedimentos: GanhoProcedimentoDTO[];
    poucos: { id: string; nome: string; atendimentos: number }[];
  };
  /** Horas livres vezes o ganho médio por hora. Só uma referência. */
  estimativa: { livre: number; mediaHora: number; valor: number } | null;
  perdas: {
    faltas: number;
    faltasValor: number;
    cancelamentos: number;
    cancelamentosValor: number;
    /** Faltas e cancelamentos cujo horário foi preenchido por outra cliente. */
    reaproveitados: number;
    minutos: number;
  };
  previsto: { medidos: number; grupos: GrupoPrevistoDTO[] };
}
