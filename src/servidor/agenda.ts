/**
 * Leitura dos dados da agenda: expediente, procedimentos, clientes, atendimentos e o "dia" pronto para a tela.
 */
import { EXPEDIENTE_PADRAO } from '@/lib/config';
import type { Categoria } from '@/lib/evolucao';
import { chaveProcedimentos, sugerirDuracao, type TempoSalvo } from '@/lib/duracao';
import { livresDoDia, minutoMinimoHoje, type ExpedienteDia, type Intervalo } from '@/lib/horarios';
import {
  deLocal, diaSemana, diasEntre, fraseDia, isoDe, minutosNoDia, msDe, nomeDoDia, paraLocal, rotuloDia, somarDias, type DataLocal,
} from '@/lib/tempo';
import { primeiroNome, rotuloProcedimentos, semAcento } from '@/lib/texto';
import type {
  AtendimentoDTO, ClienteDTO, ClienteResumoDTO, CompromissoDTO, DiaDTO, DiaInteiroDTO, DiaLivreDTO, HabitualDTO,
  Pagamento, ProcedimentoDTO, SugestaoDTO, SyncGoogle, TempoClienteDTO,
} from '@/lib/tipos';
import type { StatusAtendimento } from '@/lib/dia';
import { gravarConfig, lerConfig, type Banco } from './banco';

/* ------------------------------------------------------------------ expediente */

export type ExpedienteSemana = Record<number, ExpedienteDia | null>;

export function lerExpediente(db: Banco): ExpedienteSemana {
  const bruto = lerConfig(db, 'expediente');
  if (!bruto) return EXPEDIENTE_PADRAO as ExpedienteSemana;
  try {
    return JSON.parse(bruto) as ExpedienteSemana;
  } catch {
    return EXPEDIENTE_PADRAO as ExpedienteSemana;
  }
}

export function gravarExpediente(db: Banco, e: ExpedienteSemana): void {
  gravarConfig(db, 'expediente', JSON.stringify(e));
}

export function intervaloEntre(db: Banco): number {
  return Number(lerConfig(db, 'intervalo_entre') ?? 0) || 0;
}

interface DiaEspecialLinha { data: string; folga: number; abre: number | null; fecha: number | null; almoco_ini: number | null; almoco_fim: number | null; rotulo: string | null }

export function diaEspecial(db: Banco, data: DataLocal): DiaEspecialLinha | null {
  return (db.prepare('SELECT * FROM dias_especiais WHERE data = ?').get(data) as DiaEspecialLinha | undefined) ?? null;
}

export function expedienteDoDia(db: Banco, data: DataLocal): { expediente: ExpedienteDia | null; especial: string | null } {
  const esp = diaEspecial(db, data);
  if (esp) {
    if (esp.folga) return { expediente: null, especial: esp.rotulo || 'Folga' };
    const almoco: Intervalo | null = esp.almoco_ini != null && esp.almoco_fim != null ? [esp.almoco_ini, esp.almoco_fim] : null;
    return { expediente: { abre: esp.abre ?? 9 * 60, fecha: esp.fecha ?? 18 * 60, almoco }, especial: esp.rotulo };
  }
  return { expediente: lerExpediente(db)[diaSemana(data)] ?? null, especial: null };
}

/* ------------------------------------------------------------------ procedimentos */

interface ProcLinha { id: string; nome: string; preco: number; tempo_medio: number; ativo: number; usos?: number; categoria?: Categoria | null; cuidados?: string | null }

export function listarProcedimentos(db: Banco, agoraMs: number, incluirInativos = false): ProcedimentoDTO[] {
  const desde = isoDe(agoraMs - 90 * 86400000);
  const linhas = db.prepare(`
    SELECT p.*, (SELECT COUNT(*) FROM atendimento_procedimentos ap JOIN atendimentos a ON a.id = ap.atendimento_id
                 WHERE ap.procedimento_id = p.id AND a.inicio >= ? AND a.status != 'cancelado') AS usos
    FROM procedimentos p ${incluirInativos ? '' : 'WHERE p.ativo = 1'}
    ORDER BY usos DESC, p.nome`).all(desde) as ProcLinha[];
  return linhas.map(l => ({ id: l.id, nome: l.nome, preco: l.preco, tempoMedio: l.tempo_medio, ativo: !!l.ativo, usos: l.usos ?? 0, categoria: l.categoria ?? 'outro', cuidados: l.cuidados ?? null }));
}

export function procedimentosPorId(db: Banco, ids: string[]): ProcLinha[] {
  if (!ids.length) return [];
  const linhas = db.prepare(`SELECT * FROM procedimentos WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as ProcLinha[];
  const porId = new Map(linhas.map(l => [l.id, l]));
  return ids.map(id => porId.get(id)).filter((x): x is ProcLinha => !!x);
}

export function menorProcedimento(db: Banco): number {
  const r = db.prepare('SELECT MIN(tempo_medio) AS m FROM procedimentos WHERE ativo = 1').get() as { m: number | null };
  return r.m ?? 5;
}

/* ------------------------------------------------------------------ atendimentos */

interface AtLinha {
  id: string; cliente_id: string; chave: string; inicio: string; fim: string; status: StatusAtendimento;
  real_inicio: string | null; real_fim: string | null; medicao_valida: number | null; preco: number; valor: number | null;
  pagamento: Pagamento | null; pago_em: string | null; duracao_sugerida: number | null; google_id: string | null;
  google_sync: SyncGoogle; google_erro: string | null; convertido: number; observacao: string | null; origem?: 'app' | 'link' | null;
  cliente_nome: string; cliente_telefone?: string | null; procs: string | null;
}

const SELECT_AT = `
  SELECT a.*, c.nome AS cliente_nome, c.telefone AS cliente_telefone,
    (SELECT json_group_array(json_object('id', p.id, 'nome', p.nome)) FROM
       (SELECT ap.procedimento_id, ap.ordem FROM atendimento_procedimentos ap WHERE ap.atendimento_id = a.id ORDER BY ap.ordem) x
       JOIN procedimentos p ON p.id = x.procedimento_id) AS procs
  FROM atendimentos a JOIN clientes c ON c.id = a.cliente_id`;

function paraDTO(l: AtLinha, data?: DataLocal): AtendimentoDTO {
  const dia = data ?? paraLocal(msDe(l.inicio)).data;
  const procedimentos = (l.procs ? JSON.parse(l.procs) : []) as { id: string; nome: string }[];
  return {
    id: l.id,
    clienteId: l.cliente_id,
    cliente: l.cliente_nome,
    telefone: l.cliente_telefone ?? null,
    procedimentos,
    rotulo: rotuloProcedimentos(procedimentos.map(p => p.nome)),
    chave: l.chave,
    data: dia,
    inicio: minutosNoDia(l.inicio, dia),
    fim: minutosNoDia(l.fim, dia),
    status: l.status,
    realInicio: l.real_inicio ? minutosNoDia(l.real_inicio, dia) : null,
    realFim: l.real_fim ? minutosNoDia(l.real_fim, dia) : null,
    medicaoValida: l.medicao_valida == null ? null : !!l.medicao_valida,
    preco: l.preco,
    valor: l.valor,
    pagamento: l.pagamento,
    pago: !!l.pago_em,
    duracaoSugerida: l.duracao_sugerida,
    google: l.google_sync,
    googleErro: l.google_erro,
    convertido: !!l.convertido,
    observacao: l.observacao,
    origem: l.origem === 'link' ? 'link' : 'app',
  };
}

export function atendimentosEntre(db: Banco, deMs: number, ateMs: number, incluirCancelados = true): AtLinha[] {
  return db.prepare(`${SELECT_AT} WHERE a.inicio < ? AND a.fim > ? ${incluirCancelados ? '' : "AND a.status != 'cancelado'"} ORDER BY a.inicio`)
    .all(isoDe(ateMs), isoDe(deMs)) as AtLinha[];
}

export function obterAtendimento(db: Banco, id: string): AtendimentoDTO | null {
  const l = db.prepare(`${SELECT_AT} WHERE a.id = ?`).get(id) as AtLinha | undefined;
  return l ? paraDTO(l) : null;
}

export function atendimentosDoDia(db: Banco, data: DataLocal): AtendimentoDTO[] {
  return atendimentosEntre(db, deLocal(data, 0), deLocal(somarDias(data, 1), 0)).map(l => paraDTO(l, data));
}

/* ------------------------------------------------------------------ compromissos do Google */

interface EvLinha { google_id: string; titulo: string | null; inicio: string | null; fim: string | null; data_ini: string | null; data_fim: string | null; dia_inteiro: number; livre: number; recorrente: number }

function eventosDoDia(db: Banco, data: DataLocal): { compromissos: CompromissoDTO[]; diaInteiro: DiaInteiroDTO[] } {
  const de = isoDe(deLocal(data, 0));
  const ate = isoDe(deLocal(somarDias(data, 1), 0));
  const comHora = db.prepare(`SELECT * FROM eventos_google WHERE dia_inteiro = 0 AND atendimento_id IS NULL AND inicio < ? AND fim > ? ORDER BY inicio`).all(ate, de) as EvLinha[];
  const inteiros = db.prepare(`SELECT * FROM eventos_google WHERE dia_inteiro = 1 AND atendimento_id IS NULL AND data_ini <= ? AND data_fim > ?`).all(data, data) as EvLinha[];
  return {
    compromissos: comHora.map(e => ({
      id: e.google_id,
      titulo: e.titulo || 'Ocupado',
      inicio: Math.max(0, minutosNoDia(e.inicio!, data)),
      fim: Math.min(1440, minutosNoDia(e.fim!, data)),
      livre: !!e.livre,
      recorrente: !!e.recorrente,
    })),
    diaInteiro: inteiros.map(e => ({ id: e.google_id, titulo: e.titulo || 'Ocupado', livre: !!e.livre })),
  };
}

/* ------------------------------------------------------------------ espaços livres */

function intervalosOcupados(ats: AtendimentoDTO[], agoraMin: number | null, ignorar?: string | null): Intervalo[] {
  const saida: Intervalo[] = [];
  for (const a of ats) {
    if (a.id === ignorar || a.status === 'cancelado' || a.status === 'faltou') continue;
    if (a.status === 'finalizado' && a.realFim != null && a.medicaoValida !== false && a.realFim < a.fim && a.realFim > a.inicio) {
      saida.push([a.inicio, a.realFim]);
    } else if (a.status === 'em_atendimento' && agoraMin != null) {
      const previsto = a.fim - a.inicio;
      const fimProvavel = Math.max(a.fim, (a.realInicio ?? a.inicio) + previsto, agoraMin);
      saida.push([a.inicio, fimProvavel]);
    } else saida.push([a.inicio, a.fim]);
  }
  return saida;
}

export function livresDe(
  db: Banco, data: DataLocal, agoraMs: number, opcoes: { ignorar?: string | null } = {},
): { expediente: ExpedienteDia | null; especial: string | null; livres: Intervalo[]; menor: number; ats: AtendimentoDTO[]; ev: ReturnType<typeof eventosDoDia> } {
  const { expediente, especial } = expedienteDoDia(db, data);
  const ats = atendimentosDoDia(db, data);
  const ev = eventosDoDia(db, data);
  const menor = menorProcedimento(db);
  const agora = paraLocal(agoraMs);
  const dif = diasEntre(agora.data, data);
  if (dif < 0) return { expediente, especial, livres: [], menor, ats, ev };
  const agoraMin = dif === 0 ? agora.min : null;
  const bloqueios: Intervalo[] = ev.compromissos.filter(c => !c.livre).map(c => [c.inicio, c.fim]);
  if (ev.diaInteiro.some(d => !d.livre)) bloqueios.push([0, 1440]);
  const livres = livresDoDia({
    expediente,
    atendimentos: intervalosOcupados(ats, agoraMin, opcoes.ignorar),
    bloqueios,
    intervaloEntre: intervaloEntre(db),
    aPartirDe: agoraMin != null ? minutoMinimoHoje(agoraMin) : null,
    menor,
  });
  return { expediente, especial, livres, menor, ats, ev };
}

/* ------------------------------------------------------------------ dia para a tela */

export function montarDia(db: Banco, data: DataLocal, agoraMs: number): DiaDTO {
  const { expediente, especial, livres, menor, ats, ev } = livresDe(db, data, agoraMs);
  const agora = paraLocal(agoraMs);
  const dif = diasEntre(agora.data, data);
  return {
    data,
    nome: nomeDoDia(data),
    hoje: dif === 0,
    passado: dif < 0,
    expediente,
    especial,
    atendimentos: ats,
    compromissos: ev.compromissos,
    diaInteiro: ev.diaInteiro,
    livres,
    menor,
    agora: agoraMs,
    agoraMin: dif === 0 ? agora.min : null,
  };
}

/** Próximos dias com espaço, para a escolha de horário na marcação. */
export function proximosDiasLivres(db: Banco, agoraMs: number, quantos: number, opcoes: { ignorar?: string | null; aPartir?: DataLocal } = {}): DiaLivreDTO[] {
  const hoje = paraLocal(agoraMs).data;
  const saida: DiaLivreDTO[] = [];
  let data = opcoes.aPartir && diasEntre(hoje, opcoes.aPartir) > 0 ? opcoes.aPartir : hoje;
  for (let i = 0; i < 60 && saida.length < quantos; i++, data = somarDias(data, 1)) {
    const r = livresDe(db, data, agoraMs, opcoes);
    if (!r.expediente) continue;
    saida.push({
      data,
      rotulo: rotuloDia(data, hoje),
      frase: fraseDia(data, hoje),
      folga: false,
      expediente: r.expediente,
      livres: r.livres,
      ocupados: [
        ...r.ats.filter(a => a.id !== opcoes.ignorar && a.status !== 'cancelado' && a.status !== 'faltou').map(a => ({ inicio: a.inicio, fim: a.fim, quem: primeiroNome(a.cliente) })),
        ...r.ev.compromissos.filter(c => !c.livre).map(c => ({ inicio: c.inicio, fim: c.fim, quem: c.titulo })),
      ],
      menor: r.menor,
    });
  }
  return saida;
}

/** Um dia específico (para "Outro dia..." ou remarcar), mesmo que seja folga. */
export function diaLivre(db: Banco, agoraMs: number, data: DataLocal, opcoes: { ignorar?: string | null } = {}): DiaLivreDTO {
  const hoje = paraLocal(agoraMs).data;
  const r = livresDe(db, data, agoraMs, opcoes);
  return {
    data,
    rotulo: rotuloDia(data, hoje),
    frase: fraseDia(data, hoje),
    folga: !r.expediente,
    expediente: r.expediente,
    livres: r.livres,
    ocupados: [
      ...r.ats.filter(a => a.id !== opcoes.ignorar && a.status !== 'cancelado' && a.status !== 'faltou').map(a => ({ inicio: a.inicio, fim: a.fim, quem: primeiroNome(a.cliente) })),
      ...r.ev.compromissos.filter(c => !c.livre).map(c => ({ inicio: c.inicio, fim: c.fim, quem: c.titulo })),
    ],
    menor: r.menor,
  };
}

/* ------------------------------------------------------------------ tempo por cliente */

export function tempoSalvo(db: Banco, clienteId: string, chave: string): TempoSalvo | null {
  const r = db.prepare('SELECT minutos, origem FROM tempos_cliente WHERE cliente_id = ? AND chave = ?').get(clienteId, chave) as TempoSalvo | undefined;
  return r ?? null;
}

export function gravarTempo(db: Banco, clienteId: string, chave: string, minutos: number, origem: 'manual' | 'mais_rapido', agoraMs: number): void {
  db.prepare(`INSERT INTO tempos_cliente (cliente_id, chave, minutos, origem, atualizado_em) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(cliente_id, chave) DO UPDATE SET minutos = excluded.minutos, origem = excluded.origem, atualizado_em = excluded.atualizado_em`)
    .run(clienteId, chave, minutos, origem, isoDe(agoraMs));
}

export function apagarTempo(db: Banco, clienteId: string, chave: string): void {
  db.prepare('DELETE FROM tempos_cliente WHERE cliente_id = ? AND chave = ?').run(clienteId, chave);
}

/** Tempos reais válidos (minutos), do mais recente ao mais antigo. */
export function temposReais(db: Banco, clienteId: string, chave: string, limite = 5, excetoId?: string): number[] {
  const linhas = db.prepare(`SELECT real_inicio, real_fim FROM atendimentos
    WHERE cliente_id = ? AND chave = ? AND status = 'finalizado' AND medicao_valida = 1 AND real_inicio IS NOT NULL AND real_fim IS NOT NULL AND id != ?
    ORDER BY inicio DESC LIMIT ?`).all(clienteId, chave, excetoId ?? '', limite) as { real_inicio: string; real_fim: string }[];
  return linhas.map(l => (msDe(l.real_fim) - msDe(l.real_inicio)) / 60000);
}

export function sugestaoDuracao(db: Banco, clienteId: string | null, procIds: string[]): SugestaoDTO {
  const procs = procedimentosPorId(db, procIds);
  const chave = chaveProcedimentos(procs.map(p => p.id));
  const tempoMedio = procs.reduce((t, p) => t + p.tempo_medio, 0);
  const nome = clienteId ? (db.prepare('SELECT nome FROM clientes WHERE id = ?').get(clienteId) as { nome: string } | undefined)?.nome ?? null : null;
  const salvo = clienteId ? tempoSalvo(db, clienteId, chave) : null;
  const reais = clienteId ? temposReais(db, clienteId, chave) : [];
  const direto = sugerirDuracao({ nomeCliente: nome, tempos: procs.map(p => p.tempo_medio), nomeProcedimento: procs[0]?.nome, salvo, reais });
  if (procs.length > 1 && clienteId && (direto.fonte === 'soma')) {
    // sem tempo próprio para a combinação: soma o tempo de cada procedimento desta cliente
    let total = 0;
    let usouCliente = false;
    for (const p of procs) {
      const s = sugerirDuracao({ nomeCliente: nome, tempos: [p.tempo_medio], nomeProcedimento: p.nome, salvo: tempoSalvo(db, clienteId, p.id), reais: temposReais(db, clienteId, p.id) });
      if (s.fonte !== 'normal') usouCliente = true;
      total += s.minutos;
    }
    return { minutos: total, fonte: 'soma', motivo: usouCliente && nome ? `Soma dos tempos de ${primeiroNome(nome)}` : 'Soma dos tempos dos procedimentos', chave, tempoMedio };
  }
  return { ...direto, chave, tempoMedio };
}

/* ------------------------------------------------------------------ clientes */

interface ClienteLinha { id: string; nome: string; telefone: string | null; observacao: string | null; ultimo: string | null }

function habitual(db: Banco, clienteId: string): HabitualDTO | null {
  const r = db.prepare(`SELECT chave, COUNT(*) AS n, MAX(inicio) AS ult FROM
      (SELECT chave, inicio FROM atendimentos WHERE cliente_id = ? AND status != 'cancelado' ORDER BY inicio DESC LIMIT 10)
    GROUP BY chave ORDER BY n DESC, ult DESC LIMIT 1`).get(clienteId) as { chave: string } | undefined;
  if (!r) return null;
  const procs = procedimentosPorId(db, r.chave.split('+'));
  if (!procs.length || procs.some(p => !p.ativo)) return null;
  const s = sugestaoDuracao(db, clienteId, procs.map(p => p.id));
  return {
    chave: r.chave,
    procedimentos: procs.map(p => ({ id: p.id, nome: p.nome })),
    rotulo: rotuloProcedimentos(procs.map(p => p.nome)),
    minutos: s.minutos,
    motivo: s.motivo,
    fonte: s.fonte,
  };
}

function resumoCliente(db: Banco, l: ClienteLinha): ClienteResumoDTO {
  return { id: l.id, nome: l.nome, telefone: l.telefone, ultimo: l.ultimo, habitual: habitual(db, l.id) };
}

const SELECT_CLIENTE = `SELECT c.id, c.nome, c.telefone, c.observacao,
  (SELECT MAX(a.inicio) FROM atendimentos a WHERE a.cliente_id = c.id AND a.status != 'cancelado') AS ultimo FROM clientes c`;

export function buscarClientes(db: Banco, termo: string, limite = 30): ClienteResumoDTO[] {
  const q = semAcento(termo);
  const linhas = q
    ? (db.prepare(`${SELECT_CLIENTE} WHERE c.nome_busca LIKE ? ORDER BY (c.nome_busca LIKE ?) DESC, ultimo DESC LIMIT ?`).all(`%${q}%`, `${q}%`, limite) as ClienteLinha[])
    : (db.prepare(`${SELECT_CLIENTE} ORDER BY c.nome_busca LIMIT ?`).all(limite) as ClienteLinha[]);
  return linhas.map(l => resumoCliente(db, l));
}

/** Recentes: quem teve atendimento por último (passado ou futuro próximo) e quem acabou de ser cadastrada. */
export function clientesRecentes(db: Banco, agoraMs: number, limite = 8): ClienteResumoDTO[] {
  const agora = isoDe(agoraMs);
  const linhas = db.prepare(`SELECT c.id, c.nome, c.telefone, c.observacao,
      MAX(COALESCE((SELECT MAX(CASE WHEN a.inicio <= ? THEN a.inicio ELSE a.criado_em END) FROM atendimentos a
                    WHERE a.cliente_id = c.id AND a.status != 'cancelado'), ''), c.criado_em) AS ultimo
    FROM clientes c ORDER BY ultimo DESC LIMIT ?`).all(agora, limite) as ClienteLinha[];
  return linhas.map(l => resumoCliente(db, l));
}

export function todosClientes(db: Banco): ClienteResumoDTO[] {
  const linhas = db.prepare(`${SELECT_CLIENTE} ORDER BY c.nome_busca`).all() as ClienteLinha[];
  return linhas.map(l => ({ id: l.id, nome: l.nome, telefone: l.telefone, ultimo: l.ultimo, habitual: null }));
}

export function perfilCliente(db: Banco, id: string): ClienteDTO | null {
  const l = db.prepare(`${SELECT_CLIENTE} WHERE c.id = ?`).get(id) as ClienteLinha | undefined;
  if (!l) return null;
  const historico = (db.prepare(`${SELECT_AT} WHERE a.cliente_id = ? ORDER BY a.inicio DESC LIMIT 60`).all(id) as AtLinha[]).map(x => paraDTO(x));
  const chaves = new Set<string>();
  for (const h of historico) if (h.status !== 'cancelado') chaves.add(h.chave);
  const salvos = db.prepare('SELECT chave, minutos, origem FROM tempos_cliente WHERE cliente_id = ?').all(id) as { chave: string; minutos: number; origem: 'manual' | 'mais_rapido' }[];
  for (const s of salvos) chaves.add(s.chave);
  const tempos: TempoClienteDTO[] = [];
  for (const chave of chaves) {
    const procs = procedimentosPorId(db, chave.split('+'));
    if (!procs.length) continue;
    const s = sugestaoDuracao(db, id, procs.map(p => p.id));
    const salvo = salvos.find(x => x.chave === chave);
    if (!salvo && s.fonte !== 'mediana') continue;
    tempos.push({
      chave,
      rotulo: rotuloProcedimentos(procs.map(p => p.nome)),
      minutos: salvo ? salvo.minutos : s.minutos,
      origem: salvo ? salvo.origem : 'mediana',
      tempoMedio: procs.reduce((t, p) => t + p.tempo_medio, 0),
    });
  }
  const validos = historico.filter(h => h.status === 'finalizado');
  return {
    ...resumoCliente(db, l),
    observacao: l.observacao,
    tempos,
    historico,
    totais: {
      atendimentos: validos.length,
      faltas: historico.filter(h => h.status === 'faltou').length,
      gasto: validos.filter(h => h.pago).reduce((t, h) => t + (h.valor ?? h.preco), 0),
      aReceber: validos.filter(h => !h.pago).reduce((t, h) => t + (h.valor ?? h.preco), 0),
    },
  };
}

/** Atendimentos de dias anteriores que ficaram sem finalizar nem marcar falta. */
export function semFinalizar(db: Banco, agoraMs: number): AtendimentoDTO[] {
  const inicioDeHoje = isoDe(deLocal(paraLocal(agoraMs).data, 0));
  return (db.prepare(`${SELECT_AT} WHERE a.status IN ('marcado', 'em_atendimento') AND a.fim <= ? ORDER BY a.inicio DESC LIMIT 60`)
    .all(inicioDeHoje) as AtLinha[]).map(x => paraDTO(x));
}

/** Atendimentos finalizados e ainda não pagos (de qualquer dia). */
export function aReceber(db: Banco): AtendimentoDTO[] {
  return (db.prepare(`${SELECT_AT} WHERE a.status = 'finalizado' AND a.pago_em IS NULL ORDER BY a.inicio DESC`).all() as AtLinha[]).map(x => paraDTO(x));
}
