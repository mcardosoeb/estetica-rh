/**
 * Mudanças na agenda: marcar, iniciar, finalizar, faltou, cancelar, remarcar, corrigir horários,
 * receber e desfazer. Cada ação devolve uma "foto" do antes para o botão Desfazer.
 */
import { avaliarFim, chaveProcedimentos, medicaoPlausivel, type TempoSalvo } from '@/lib/duracao';
import { conflitos as acharConflitos } from '@/lib/horarios';
import { deLocal, isoDe, msDe, paraLocal, type DataLocal } from '@/lib/tempo';
import { limparNome, primeiroNome, semAcento } from '@/lib/texto';
import type { AtendimentoDTO, Pagamento } from '@/lib/tipos';
import {
  apagarTempo, gravarTempo, livresDe, obterAtendimento, procedimentosPorId, sugestaoDuracao, tempoSalvo, temposReais,
} from './agenda';
import type { Banco, Mundo } from './banco';
import { enfileirar, enfileirarApagarOrfao, sincronizaComGoogle } from './google/fila';
import { categoriaPeloNome, type Categoria } from '@/lib/evolucao';
import { novoId } from './ids';

export class ErroAgenda extends Error {
  constructor(public codigo: string, mensagem: string, public status = 400, public extra: Record<string, unknown> = {}) {
    super(mensagem);
  }
}

export interface Foto {
  status: AtendimentoDTO['status'];
  inicio: string;
  fim: string;
  real_inicio: string | null;
  real_fim: string | null;
  medicao_valida: number | null;
  valor: number | null;
  pagamento: Pagamento | null;
  pago_em: string | null;
  tempo?: { chave: string; antes: TempoSalvo | null } | null;
}

interface Linha extends Omit<Foto, 'tempo'> {
  id: string; cliente_id: string; chave: string; preco: number; duracao_sugerida: number | null; google_sync: string; google_id: string | null;
  convertido: number;
}

function linha(db: Banco, id: string): Linha {
  const l = db.prepare('SELECT * FROM atendimentos WHERE id = ?').get(id) as Linha | undefined;
  if (!l) throw new ErroAgenda('nao_encontrado', 'Esse atendimento não existe mais.', 404);
  return l;
}

function foto(l: Linha, tempo?: Foto['tempo']): Foto {
  return {
    status: l.status, inicio: l.inicio, fim: l.fim, real_inicio: l.real_inicio, real_fim: l.real_fim,
    medicao_valida: l.medicao_valida, valor: l.valor, pagamento: l.pagamento, pago_em: l.pago_em, tempo: tempo ?? null,
  };
}

/* ------------------------------------------------------------------ clientes */

export function criarCliente(db: Banco, nome: string, telefone: string | null, agoraMs: number, id = novoId()): string {
  const n = limparNome(nome);
  if (!n) throw new ErroAgenda('nome', 'Escreva o nome da cliente.');
  const existe = db.prepare('SELECT id FROM clientes WHERE id = ?').get(id) as { id: string } | undefined;
  if (existe) return existe.id;
  const agora = isoDe(agoraMs);
  db.prepare('INSERT INTO clientes (id, nome, nome_busca, telefone, observacao, criado_em, atualizado_em) VALUES (?, ?, ?, ?, NULL, ?, ?)')
    .run(id, n, semAcento(n), telefone?.trim() || null, agora, agora);
  return id;
}

export function editarCliente(db: Banco, id: string, campos: { nome?: string; telefone?: string | null; observacao?: string | null }, agoraMs: number): void {
  const atual = db.prepare('SELECT * FROM clientes WHERE id = ?').get(id) as { nome: string; telefone: string | null; observacao: string | null } | undefined;
  if (!atual) throw new ErroAgenda('nao_encontrado', 'Essa cliente não existe mais.', 404);
  const nome = campos.nome !== undefined ? limparNome(campos.nome) : atual.nome;
  if (!nome) throw new ErroAgenda('nome', 'O nome não pode ficar vazio.');
  const telefone = campos.telefone !== undefined ? (campos.telefone?.trim() || null) : atual.telefone;
  const observacao = campos.observacao !== undefined ? (campos.observacao?.trim() || null) : atual.observacao;
  db.prepare('UPDATE clientes SET nome = ?, nome_busca = ?, telefone = ?, observacao = ?, atualizado_em = ? WHERE id = ?')
    .run(nome, semAcento(nome), telefone, observacao, isoDe(agoraMs), id);
  // o título dos eventos futuros no Google usa o nome: atualiza
  if (campos.nome !== undefined && nome !== atual.nome) {
    const futuros = db.prepare("SELECT id FROM atendimentos WHERE cliente_id = ? AND status = 'marcado' AND inicio > ? AND convertido = 0").all(id, isoDe(agoraMs)) as { id: string }[];
    for (const f of futuros) enfileirar(db, f.id, 'atualizar', agoraMs);
  }
}

/* ------------------------------------------------------------------ procedimentos */

export function salvarProcedimento(db: Banco, p: { id?: string; nome: string; preco: number; tempoMedio: number; ativo?: boolean; categoria?: Categoria; cuidados?: string | null }, agoraMs: number): string {
  const nome = limparNome(p.nome);
  if (!nome) throw new ErroAgenda('nome', 'Escreva o nome do procedimento.');
  if (!(p.tempoMedio >= 5 && p.tempoMedio <= 600)) throw new ErroAgenda('tempo', 'O tempo médio precisa ficar entre 5 min e 10 h.');
  if (!(p.preco >= 0 && p.preco <= 10_000_000)) throw new ErroAgenda('preco', 'Confira o valor.');
  const agora = isoDe(agoraMs);
  const repetido = db.prepare('SELECT id FROM procedimentos WHERE lower(nome) = lower(?) AND id != ?').get(nome, p.id ?? '') as { id: string } | undefined;
  if (repetido) throw new ErroAgenda('repetido', 'Já existe um procedimento com esse nome.');
  if (p.id) {
    const r = db.prepare('UPDATE procedimentos SET nome = ?, preco = ?, tempo_medio = ?, ativo = ?, atualizado_em = ? WHERE id = ?')
      .run(nome, Math.round(p.preco), Math.round(p.tempoMedio), p.ativo === false ? 0 : 1, agora, p.id);
    if (!r.changes) throw new ErroAgenda('nao_encontrado', 'Esse procedimento não existe mais.', 404);
    if (p.categoria) db.prepare('UPDATE procedimentos SET categoria = ? WHERE id = ?').run(p.categoria, p.id);
    if (p.cuidados !== undefined) db.prepare('UPDATE procedimentos SET cuidados = ? WHERE id = ?').run(p.cuidados?.trim() || null, p.id);
    return p.id;
  }
  const id = novoId();
  db.prepare('INSERT INTO procedimentos (id, nome, preco, tempo_medio, ativo, criado_em, atualizado_em, categoria, cuidados) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)')
    .run(id, nome, Math.round(p.preco), Math.round(p.tempoMedio), agora, agora, p.categoria ?? categoriaPeloNome(nome), p.cuidados?.trim() || null);
  return id;
}

/* ------------------------------------------------------------------ marcar */

export interface NovoAtendimento {
  id: string;
  clienteId: string;
  procedimentos: string[];
  data: DataLocal;
  inicio: number;
  duracao: number;
  lembrar?: boolean;
  forcar?: boolean;
  observacao?: string | null;
  /** Transformar um compromisso do Google em atendimento. */
  googleId?: string | null;
}

export interface Conflito {
  quem: string;
  inicio: number;
  fim: number;
}

export function verificarConflitos(db: Banco, data: DataLocal, inicio: number, fim: number, agoraMs: number, ignorar?: string | null, ignorarEvento?: string | null): Conflito[] {
  const r = livresDe(db, data, agoraMs, { ignorar });
  const ocupados = [
    ...r.ats.filter(a => a.id !== ignorar && ['marcado', 'em_atendimento', 'finalizado'].includes(a.status))
      .map(a => ({ quem: primeiroNome(a.cliente), inicio: a.inicio, fim: a.fim })),
    ...r.ev.compromissos.filter(c => !c.livre && c.id !== ignorarEvento).map(c => ({ quem: c.titulo, inicio: c.inicio, fim: c.fim })),
  ];
  const lista = acharConflitos(ocupados, inicio, fim);
  if (r.expediente?.almoco && r.expediente.almoco[0] < fim && r.expediente.almoco[1] > inicio) {
    lista.push({ quem: 'o almoço', inicio: r.expediente.almoco[0], fim: r.expediente.almoco[1] });
  }
  return lista;
}

export function criarAtendimento(
  db: Banco, mundo: Mundo, e: NovoAtendimento, agoraMs: number, sincroniza = sincronizaComGoogle(mundo),
): { atendimento: AtendimentoDTO; conflitos: Conflito[]; repetido: boolean } {
  const existente = obterAtendimento(db, e.id);
  if (existente) return { atendimento: existente, conflitos: [], repetido: true };
  const cliente = db.prepare('SELECT id, nome FROM clientes WHERE id = ?').get(e.clienteId) as { id: string; nome: string } | undefined;
  if (!cliente) throw new ErroAgenda('cliente', 'Escolha a cliente.');
  const procs = procedimentosPorId(db, e.procedimentos);
  if (!procs.length || procs.length !== new Set(e.procedimentos).size) throw new ErroAgenda('procedimento', 'Escolha o procedimento.');
  if (!(e.duracao >= 5 && e.duracao <= 600)) throw new ErroAgenda('duracao', 'A duração precisa ficar entre 5 min e 10 h.');
  if (!(e.inicio >= 0 && e.inicio < 1440)) throw new ErroAgenda('horario', 'Horário inválido.');
  const fim = e.inicio + e.duracao;
  let evento: { google_id: string; etag: string | null; inicio: string | null; fim: string | null } | undefined;
  if (e.googleId) {
    evento = db.prepare('SELECT google_id, etag, inicio, fim FROM eventos_google WHERE google_id = ? AND atendimento_id IS NULL').get(e.googleId) as typeof evento;
    if (!evento) throw new ErroAgenda('evento', 'Esse compromisso não está mais no Google Agenda.', 404);
  }
  const conflitos = verificarConflitos(db, e.data, e.inicio, fim, agoraMs, null, e.googleId);
  if (conflitos.length && !e.forcar) return { atendimento: null as unknown as AtendimentoDTO, conflitos, repetido: false };

  const sugestao = sugestaoDuracao(db, cliente.id, procs.map(p => p.id));
  const chave = chaveProcedimentos(procs.map(p => p.id));
  const agora = isoDe(agoraMs);
  db.transaction(() => {
    db.prepare(`INSERT INTO atendimentos (id, cliente_id, chave, inicio, fim, status, preco, duracao_sugerida, google_id, google_etag, google_inicio, google_fim,
        google_sync, convertido, observacao, criado_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, 'marcado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      e.id, cliente.id, chave, isoDe(deLocal(e.data, e.inicio)), isoDe(deLocal(e.data, fim)),
      procs.reduce((t, p) => t + p.preco, 0), sugestao.minutos,
      evento?.google_id ?? null, evento?.etag ?? null, evento?.inicio ?? null, evento?.fim ?? null,
      evento || sincroniza ? 'pendente' : 'local', evento ? 1 : 0, e.observacao?.trim() || null, agora, agora,
    );
    procs.forEach((p, i) => db.prepare('INSERT INTO atendimento_procedimentos (atendimento_id, procedimento_id, ordem, preco, tempo) VALUES (?, ?, ?, ?, ?)')
      .run(e.id, p.id, i, p.preco, p.tempo_medio));
    if (e.lembrar && e.duracao !== sugestao.minutos) gravarTempo(db, cliente.id, chave, e.duracao, 'manual', agoraMs);
    if (evento) {
      // o compromisso some da lista, mas fica guardado para o Desfazer
      db.prepare('UPDATE eventos_google SET atendimento_id = ? WHERE google_id = ?').run(e.id, evento.google_id);
      if (sincroniza) enfileirar(db, e.id, 'atualizar', agoraMs);
      else db.prepare("UPDATE atendimentos SET google_sync = 'local' WHERE id = ?").run(e.id);
    } else if (sincroniza) {
      enfileirar(db, e.id, 'criar', agoraMs);
    }
  })();
  return { atendimento: obterAtendimento(db, e.id)!, conflitos, repetido: false };
}

/* ------------------------------------------------------------------ iniciar e finalizar */

export function iniciar(db: Banco, id: string, agoraMs: number): Foto {
  const l = linha(db, id);
  if (l.status !== 'marcado') throw new ErroAgenda('status', 'Esse atendimento não está esperando para começar.', 409);
  const outro = db.prepare("SELECT id FROM atendimentos WHERE status = 'em_atendimento' AND id != ? LIMIT 1").get(id) as { id: string } | undefined;
  if (outro) throw new ErroAgenda('outro_em_atendimento', 'Finalize o atendimento atual antes.', 409, { outroId: outro.id });
  const antes = foto(l);
  db.prepare("UPDATE atendimentos SET status = 'em_atendimento', real_inicio = ?, real_fim = NULL, atualizado_em = ? WHERE id = ?")
    .run(isoDe(Math.floor(agoraMs / 60000) * 60000), isoDe(agoraMs), id);
  return antes;
}

export interface DadosFinalizar {
  valor: number;
  pagamento: Pagamento;
  /** Minutos no dia do atendimento (para corrigir na hora). */
  realInicio?: number | null;
  realFim?: number | null;
  /** Ela deixou marcado "Lembrar X min": guarda o tempo mais rápido. */
  lembrarMaisRapido?: number | null;
  /** Ela marcou "Atualizar para X min". */
  atualizarPara?: number | null;
}

export function finalizar(db: Banco, id: string, d: DadosFinalizar, agoraMs: number): Foto {
  const l = linha(db, id);
  if (!['marcado', 'em_atendimento', 'faltou'].includes(l.status)) throw new ErroAgenda('status', 'Esse atendimento já foi finalizado.', 409);
  if (!(d.valor >= 0 && d.valor <= 10_000_000)) throw new ErroAgenda('valor', 'Confira o valor.');
  const data = paraLocal(msDe(l.inicio)).data;
  const realInicioMs = d.realInicio != null ? deLocal(data, d.realInicio) : l.real_inicio ? msDe(l.real_inicio) : null;
  const realFimMs = d.realFim != null ? deLocal(data, d.realFim) : l.status === 'em_atendimento' ? Math.floor(agoraMs / 60000) * 60000 : null;
  if (realInicioMs != null && realFimMs != null && realFimMs <= realInicioMs) throw new ErroAgenda('horario', 'O fim precisa ser depois do início.');
  const marcado = (msDe(l.fim) - msDe(l.inicio)) / 60000;
  const valida = realInicioMs != null && realFimMs != null
    ? medicaoPlausivel(Math.min(marcado, l.duracao_sugerida ?? marcado), (realFimMs - realInicioMs) / 60000) : null;
  const chave = l.chave;
  const tempoAntes = tempoSalvo(db, l.cliente_id, chave);
  const mexeTempo = (d.lembrarMaisRapido && valida) || d.atualizarPara;
  const antes = foto(l, mexeTempo ? { chave, antes: tempoAntes } : null);
  db.transaction(() => {
    db.prepare(`UPDATE atendimentos SET status = 'finalizado', real_inicio = ?, real_fim = ?, medicao_valida = ?, valor = ?, pagamento = ?, pago_em = ?, atualizado_em = ? WHERE id = ?`)
      .run(realInicioMs != null ? isoDe(realInicioMs) : null, realFimMs != null ? isoDe(realFimMs) : null, valida == null ? null : valida ? 1 : 0,
        Math.round(d.valor), d.pagamento, d.pagamento === 'depois' ? null : isoDe(agoraMs), isoDe(agoraMs), id);
    if (d.lembrarMaisRapido && valida && d.lembrarMaisRapido >= 5 && d.lembrarMaisRapido <= 600) {
      gravarTempo(db, l.cliente_id, chave, Math.round(d.lembrarMaisRapido), 'mais_rapido', agoraMs);
    } else if (d.atualizarPara && d.atualizarPara >= 5 && d.atualizarPara <= 600) {
      gravarTempo(db, l.cliente_id, chave, Math.round(d.atualizarPara), 'manual', agoraMs);
    }
  })();
  return antes;
}

/** O que o Finalizar deve sugerir (lembrar mais rápido / perguntar se atualiza). */
export function previaFim(db: Banco, id: string, agoraMs: number, realInicio?: number | null, realFim?: number | null) {
  const l = linha(db, id);
  const data = paraLocal(msDe(l.inicio)).data;
  const ini = realInicio != null ? deLocal(data, realInicio) : l.real_inicio ? msDe(l.real_inicio) : null;
  const fim = realFim != null ? deLocal(data, realFim) : Math.floor(agoraMs / 60000) * 60000;
  if (ini == null) return null;
  const marcado = (msDe(l.fim) - msDe(l.inicio)) / 60000;
  return avaliarFim({
    marcado,
    sugerido: l.duracao_sugerida,
    real: (fim - ini) / 60000,
    salvo: tempoSalvo(db, l.cliente_id, l.chave),
    anteriores: temposReais(db, l.cliente_id, l.chave, 5, id),
  });
}

/* ------------------------------------------------------------------ outras ações */

export function faltou(db: Banco, id: string, agoraMs: number): Foto {
  const l = linha(db, id);
  if (!['marcado', 'em_atendimento'].includes(l.status)) throw new ErroAgenda('status', 'Esse atendimento não pode virar falta.', 409);
  const antes = foto(l);
  db.prepare("UPDATE atendimentos SET status = 'faltou', real_inicio = NULL, real_fim = NULL, atualizado_em = ? WHERE id = ?").run(isoDe(agoraMs), id);
  return antes;
}

export function cancelar(db: Banco, id: string, agoraMs: number): Foto {
  const l = linha(db, id);
  if (!['marcado', 'em_atendimento', 'faltou'].includes(l.status)) throw new ErroAgenda('status', 'Esse atendimento não pode ser cancelado.', 409);
  const antes = foto(l);
  db.transaction(() => {
    db.prepare("UPDATE atendimentos SET status = 'cancelado', atualizado_em = ? WHERE id = ?").run(isoDe(agoraMs), id);
    enfileirar(db, id, 'apagar', agoraMs);
  })();
  return antes;
}

export function remarcar(db: Banco, id: string, n: { data: DataLocal; inicio: number; duracao: number; forcar?: boolean; lembrar?: boolean }, agoraMs: number): { antes: Foto; conflitos: Conflito[] } {
  const l = linha(db, id);
  if (!['marcado', 'faltou'].includes(l.status)) throw new ErroAgenda('status', 'Só dá para remarcar atendimentos que ainda não começaram.', 409);
  if (!(n.duracao >= 5 && n.duracao <= 600) || !(n.inicio >= 0 && n.inicio < 1440)) throw new ErroAgenda('horario', 'Horário inválido.');
  const conflitos = verificarConflitos(db, n.data, n.inicio, n.inicio + n.duracao, agoraMs, id);
  if (conflitos.length && !n.forcar) return { antes: foto(l), conflitos };
  const tempoAntes = n.lembrar ? { chave: l.chave, antes: tempoSalvo(db, l.cliente_id, l.chave) } : null;
  const antes = foto(l, tempoAntes);
  db.transaction(() => {
    db.prepare("UPDATE atendimentos SET inicio = ?, fim = ?, status = 'marcado', atualizado_em = ? WHERE id = ?")
      .run(isoDe(deLocal(n.data, n.inicio)), isoDe(deLocal(n.data, n.inicio + n.duracao)), isoDe(agoraMs), id);
    if (n.lembrar) gravarTempo(db, l.cliente_id, l.chave, n.duracao, 'manual', agoraMs);
    enfileirar(db, id, 'atualizar', agoraMs);
  })();
  return { antes, conflitos: [] };
}

/** Corrige horários reais esquecidos (minutos no dia do atendimento). */
export function corrigirHorarios(db: Banco, id: string, realInicio: number, realFim: number, agoraMs: number): Foto {
  const l = linha(db, id);
  if (l.status !== 'finalizado' && l.status !== 'em_atendimento') throw new ErroAgenda('status', 'Só dá para corrigir horários de atendimentos que aconteceram.', 409);
  if (!(realFim > realInicio)) throw new ErroAgenda('horario', 'O fim precisa ser depois do início.');
  const data = paraLocal(msDe(l.inicio)).data;
  const antes = foto(l);
  const marcado = (msDe(l.fim) - msDe(l.inicio)) / 60000;
  const valida = medicaoPlausivel(Math.min(marcado, l.duracao_sugerida ?? marcado), realFim - realInicio);
  if (l.status === 'em_atendimento') {
    db.prepare('UPDATE atendimentos SET real_inicio = ?, atualizado_em = ? WHERE id = ?').run(isoDe(deLocal(data, realInicio)), isoDe(agoraMs), id);
  } else {
    db.prepare('UPDATE atendimentos SET real_inicio = ?, real_fim = ?, medicao_valida = ?, atualizado_em = ? WHERE id = ?')
      .run(isoDe(deLocal(data, realInicio)), isoDe(deLocal(data, realFim)), valida ? 1 : 0, isoDe(agoraMs), id);
  }
  return antes;
}

export function receber(db: Banco, id: string, pagamento: Exclude<Pagamento, 'depois'>, agoraMs: number): Foto {
  const l = linha(db, id);
  if (l.status !== 'finalizado') throw new ErroAgenda('status', 'Esse atendimento ainda não foi finalizado.', 409);
  const antes = foto(l);
  db.prepare('UPDATE atendimentos SET pagamento = ?, pago_em = ?, atualizado_em = ? WHERE id = ?').run(pagamento, isoDe(agoraMs), isoDe(agoraMs), id);
  return antes;
}

export function editarObservacao(db: Banco, id: string, observacao: string | null, agoraMs: number): void {
  linha(db, id);
  db.prepare('UPDATE atendimentos SET observacao = ?, atualizado_em = ? WHERE id = ?').run(observacao?.trim() || null, isoDe(agoraMs), id);
}

/**
 * Desfazer: volta a foto. Se o horário ou a existência mudaram, o Google é atualizado também.
 * `sincroniza`: o mundo grava no Google (um cancelamento desfeito volta para lá mesmo se nunca tinha ido).
 */
export function restaurar(db: Banco, id: string, f: Foto, agoraMs: number, sincroniza = false): void {
  const l = linha(db, id);
  db.transaction(() => {
    if (l.status === 'cancelado' && f.status !== 'cancelado' && l.google_sync === 'local' && sincroniza && !l.convertido) {
      db.prepare("UPDATE atendimentos SET google_sync = 'pendente' WHERE id = ?").run(id);
    }
    db.prepare(`UPDATE atendimentos SET status = ?, inicio = ?, fim = ?, real_inicio = ?, real_fim = ?, medicao_valida = ?, valor = ?, pagamento = ?, pago_em = ?, atualizado_em = ? WHERE id = ?`)
      .run(f.status, f.inicio, f.fim, f.real_inicio, f.real_fim, f.medicao_valida, f.valor, f.pagamento, f.pago_em, isoDe(agoraMs), id);
    if (f.tempo) {
      if (f.tempo.antes) gravarTempo(db, l.cliente_id, f.tempo.chave, f.tempo.antes.minutos, f.tempo.antes.origem, agoraMs);
      else apagarTempo(db, l.cliente_id, f.tempo.chave);
    }
    if (l.status === 'cancelado' && f.status !== 'cancelado') enfileirar(db, id, 'criar', agoraMs);
    else if (f.status === 'cancelado' && l.status !== 'cancelado') enfileirar(db, id, 'apagar', agoraMs);
    else if (f.inicio !== l.inicio || f.fim !== l.fim) enfileirar(db, id, 'atualizar', agoraMs);
  })();
}

/** Desfazer logo depois de marcar: tira o atendimento do app (e o evento do Google, se já foi para lá). */
export function desfazerMarcacao(db: Banco, id: string, agoraMs: number): void {
  const l = linha(db, id);
  if (l.status !== 'marcado') throw new ErroAgenda('status', 'Esse atendimento já mudou; use Cancelar.', 409);
  if (l.convertido) {
    // volta a ser só um compromisso do Google; o evento dela não é apagado
    db.transaction(() => {
      db.prepare('DELETE FROM fila_google WHERE atendimento_id = ?').run(id);
      db.prepare('DELETE FROM atendimentos WHERE id = ?').run(id);
      db.prepare('UPDATE eventos_google SET atendimento_id = NULL WHERE atendimento_id = ?').run(id);
    })();
    return;
  }
  // o id do evento é gravado antes do envio: com ele, o evento pode já estar no Google
  const podeEstarNoGoogle = l.google_sync !== 'local' && !!l.google_id;
  db.transaction(() => {
    db.prepare('DELETE FROM fila_google WHERE atendimento_id = ?').run(id);
    db.prepare('DELETE FROM atendimentos WHERE id = ?').run(id);
    if (podeEstarNoGoogle) enfileirarApagarOrfao(db, id, agoraMs);
  })();
}
