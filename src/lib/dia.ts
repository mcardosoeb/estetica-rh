/**
 * Leitura do dia: quem está em atendimento, a próxima, atraso calmo (nunca remarca sozinho)
 * e o resumo de uma linha. Funções puras.
 */
import { reais } from './dinheiro';
import { duracaoTexto, hh } from './tempo';
import { listaE, plural, primeiroNome } from './texto';

export type StatusAtendimento = 'marcado' | 'em_atendimento' | 'finalizado' | 'faltou' | 'cancelado';

export interface AtendimentoLeitura {
  id: string;
  cliente: string;
  inicio: number;
  fim: number;
  status: StatusAtendimento;
  realInicio?: number | null;
  preco: number;
  valor?: number | null;
  pagamento?: string | null;
  pago?: boolean;
}

export interface Atraso {
  quem: AtendimentoLeitura;
  /** Minutos que o atendimento atual começou depois do marcado (0 se não começou atrasado). */
  comecouDepois: number;
  /** A próxima ainda não começou e já passou da hora. */
  esperando: boolean;
  afetados: { id: string; nome: string; por: number }[];
}

export interface LeituraDia<T extends AtendimentoLeitura = AtendimentoLeitura> {
  atual: T | null;
  proxima: T | null;
  depois: T | null;
  finalizados: T[];
  /** Marcados cujo horário já passou sem Iniciar/Finalizar: ela decide (finalizar, faltou). */
  esquecidos: T[];
  total: number;
  recebido: number;
  aReceber: number;
  atraso: Atraso | null;
  atrasoPorId: Map<string, number>;
}

export function lerDia<T extends AtendimentoLeitura>(ats: T[], agora: number): LeituraDia<T> {
  const validos = ats.filter(a => a.status !== 'cancelado');
  const atual = validos.filter(a => a.status === 'em_atendimento').sort((a, b) => a.inicio - b.inicio)[0] ?? null;
  const marcados = validos.filter(a => a.status === 'marcado').sort((a, b) => a.inicio - b.inicio);
  const pendentes = marcados.filter(a => a.fim > agora);
  const esquecidos = marcados.filter(a => a.fim <= agora);
  const proxima = pendentes[0] ?? null;
  const depois = pendentes[1] ?? null;
  const finalizados = validos.filter(a => a.status === 'finalizado');
  const recebido = finalizados.reduce((t, a) => t + (a.pago ? (a.valor ?? a.preco) : 0), 0);
  const aReceber = finalizados.reduce((t, a) => t + (!a.pago ? (a.valor ?? a.preco) : 0), 0);

  let atraso: Atraso | null = null;
  if (atual && atual.realInicio != null) {
    const previsto = atual.fim - atual.inicio;
    let t = Math.max(atual.realInicio + previsto, agora);
    const afetados: Atraso['afetados'] = [];
    for (const a of marcados) {
      if (a.inicio < atual.inicio) continue;
      if (t > a.inicio) { afetados.push({ id: a.id, nome: primeiroNome(a.cliente), por: Math.round(t - a.inicio) }); t += a.fim - a.inicio; }
      else break;
    }
    if (afetados.length && Math.max(...afetados.map(x => x.por)) >= 5) {
      atraso = { quem: atual, comecouDepois: Math.max(0, Math.round(atual.realInicio - atual.inicio)), esperando: false, afetados };
    }
  } else if (!atual && proxima && agora - proxima.inicio >= 5) {
    let t = agora + (proxima.fim - proxima.inicio);
    const afetados: Atraso['afetados'] = [];
    for (const a of marcados) {
      if (a.inicio <= proxima.inicio) continue;
      if (t > a.inicio) { afetados.push({ id: a.id, nome: primeiroNome(a.cliente), por: Math.round(t - a.inicio) }); t += a.fim - a.inicio; }
      else break;
    }
    if (afetados.length && Math.max(...afetados.map(x => x.por)) >= 5) {
      atraso = { quem: proxima, comecouDepois: 0, esperando: true, afetados };
    }
  }
  const atrasoPorId = new Map<string, number>(atraso ? atraso.afetados.map(x => [x.id, x.por]) : []);
  return {
    atual, proxima, depois, finalizados, esquecidos,
    total: validos.filter(a => a.status !== 'faltou').length,
    recebido, aReceber, atraso, atrasoPorId,
  };
}

/** "5 de 10 finalizados, R$ 700 recebido, 1h30 livre" */
export function textoResumo(l: LeituraDia, livreRestante: number, longo = false): string {
  const partes: string[] = [];
  if (l.total === 0) partes.push('Nenhum atendimento');
  else partes.push(`${l.finalizados.length} de ${l.total} ${plural(l.total, 'finalizado', 'finalizados')}`);
  if (l.recebido > 0 || l.finalizados.length) partes.push(`${reais(l.recebido)} recebido`);
  if (l.aReceber > 0) partes.push(`${reais(l.aReceber)} a receber`);
  if (livreRestante > 0) partes.push(longo ? `${duracaoTexto(livreRestante)} livre até o fim do dia` : `${duracaoTexto(livreRestante)} livre`);
  return partes.join(', ');
}

/** Texto calmo de atraso. Nunca remarca nada sozinho. */
export function textoAtraso(a: Atraso | null): string {
  if (!a) return '';
  const nomes = [...new Set(a.afetados.map(x => x.nome))];
  const por = Math.max(...a.afetados.map(x => x.por));
  const quem = primeiroNome(a.quem.cliente);
  const inicio = a.esperando
    ? `${quem} era às ${hh(a.quem.inicio)}. `
    : a.comecouDepois >= 5 ? `${quem} começou ${a.comecouDepois} min depois. ` : `${quem} deve passar do horário. `;
  const quantas = a.afetados.length;
  if (nomes.length === 1) return inicio + `${nomes[0]} pode atrasar uns ${por} min.`;
  // num LED Day a fila pode ser longa: acima de 3, diz quantas em vez de uma lista de nomes
  if (nomes.length > 3) return inicio + `As próximas ${quantas} clientes podem atrasar uns ${por} min.`;
  return inicio + `${listaE(nomes)} podem atrasar uns ${por} min.`;
}
