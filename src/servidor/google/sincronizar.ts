/**
 * Sincronização com o Google Agenda, nos dois sentidos.
 *
 * Empurrar: a fila de gravações (criar, atualizar, apagar) leva as mudanças do app para o Google.
 * Puxar: as mudanças da agenda escolhida chegam pelo syncToken (410 = começa do zero).
 *
 * Regras:
 * - O Google é a referência para data, horário e existência. Se mudarem ou apagarem lá, o app segue
 *   (só nos atendimentos que ainda não aconteceram) e deixa um aviso.
 * - Numa edição ao mesmo tempo nos dois lados, fica o horário do Google.
 * - O app só altera ou apaga eventos que ele criou, ou um evento que ela transformou em atendimento.
 *   Nunca convida ninguém nem manda e-mail (sem convidados, sendUpdates=none).
 * - Os eventos do app têm o id do atendimento e propriedades privadas (encaixeId, encaixeMundo):
 *   uma resposta perdida no caminho não vira evento repetido.
 */
import { APP } from '@/lib/config';
import { fraseDia, hh, isoDe, paraLocal } from '@/lib/tempo';
import { rotuloProcedimentos } from '@/lib/texto';
import type { Mundo } from '@/lib/tipos';
import { googleConfigurado } from '../ambiente';
import { bancoDoMundo, bancoDoSistema, gravarConfig, idDoMundo, lerConfig, type Banco } from '../banco';
import { registrar, registrarErro } from '../log';
import { agoraDoMundo } from '../relogio';
import { clienteHttp, ErroGoogle, ErroReconectar, type ClienteGoogle, type EventoGoogle } from './api';
import { lerConexao } from './conexao';
import { sincronizaComGoogle, tentarDeNovo, type AcaoGoogle } from './fila';
import { marcarReconectar, provedorDeToken } from './oauth';

const DIA = 86400000;
/** Janela da sincronização completa: 60 dias para trás e 400 para a frente. */
const JANELA_PASSADO = 60 * DIA;
const JANELA_FUTURO = 400 * DIA;
/** Espera entre tentativas de uma gravação que falhou (minutos). */
const ESPERAS_MIN = [1, 5, 15, 60, 180];
const INTERVALO_MINIMO_MS = 30000;

export interface Alvo {
  db: Banco;
  google: ClienteGoogle;
  /** Agenda escolhida por ela. */
  agenda: string;
  /** "Agora" do mundo (a fila usa o mesmo relógio das ações). */
  agoraMs: number;
}

export interface ResultadoSync {
  ok: boolean;
  enviados: number;
  recebidos: number;
  erro: 'reconectar' | 'agenda' | 'rede' | 'google' | null;
}

/** A agenda escolhida sumiu ou ela perdeu o acesso. */
export class ErroAgendaSumiu extends Error {}

interface ItemFila {
  atendimento_id: string;
  acao: AcaoGoogle;
  tentativas: number;
  versao: number;
}

interface AtSync {
  id: string;
  cliente_nome: string;
  inicio: string;
  fim: string;
  status: string;
  google_id: string | null;
  google_etag: string | null;
  google_inicio: string | null;
  google_fim: string | null;
  google_agenda: string | null;
  convertido: number;
  procs: string | null;
}

function lerAt(db: Banco, id: string): AtSync | null {
  return (db.prepare(`SELECT a.id, a.inicio, a.fim, a.status, a.google_id, a.google_etag, a.google_inicio, a.google_fim, a.google_agenda,
      a.convertido, c.nome AS cliente_nome,
      (SELECT json_group_array(nome) FROM (SELECT p.nome FROM atendimento_procedimentos ap JOIN procedimentos p ON p.id = ap.procedimento_id
        WHERE ap.atendimento_id = a.id ORDER BY ap.ordem)) AS procs
    FROM atendimentos a JOIN clientes c ON c.id = a.cliente_id WHERE a.id = ?`).get(id) as AtSync | undefined) ?? null;
}

/* ------------------------------------------------------------------ eventos */

type Horario = { diaInteiro: false; inicio: string; fim: string } | { diaInteiro: true; dataIni: string; dataFim: string };

/** Horário de um evento do Google no formato do banco (ISO em UTC, ou datas para dia inteiro). */
export function horarioDoEvento(ev: EventoGoogle): Horario | null {
  if (ev.start?.dateTime && ev.end?.dateTime) {
    const i = Date.parse(ev.start.dateTime);
    const f = Date.parse(ev.end.dateTime);
    if (!Number.isFinite(i) || !Number.isFinite(f)) return null;
    return { diaInteiro: false, inicio: isoDe(i), fim: isoDe(Math.max(i, f)) };
  }
  if (ev.start?.date && /^\d{4}-\d{2}-\d{2}$/.test(ev.start.date)) {
    const ini = ev.start.date;
    const fim = ev.end?.date && ev.end.date > ini ? ev.end.date : null;
    return { diaInteiro: true, dataIni: ini, dataFim: fim ?? proximoDia(ini) };
  }
  return null;
}

function proximoDia(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
}

function mesmoHorario(ev: EventoGoogle, inicio: string | null, fim: string | null): boolean {
  const h = horarioDoEvento(ev);
  return !!h && !h.diaInteiro && h.inicio === inicio && h.fim === fim;
}

/** Eventos que não ocupam a agenda dela: local de trabalho, aniversários e convites recusados. */
function semEfeito(ev: EventoGoogle): boolean {
  return ev.eventType === 'workingLocation' || ev.eventType === 'birthday' || !!ev.attendees?.some(p => p.self && p.responseStatus === 'declined');
}

const semMs = (iso: string) => iso.replace(/\.\d{3}Z$/, 'Z');

function propriedades(db: Banco, at: AtSync): Record<string, string> {
  return { encaixe: '1', encaixeId: at.id, encaixeMundo: idDoMundo(db) };
}

/** Evento de um atendimento criado pelo app. Sem convidados: ninguém recebe convite nem e-mail. */
export function corpoDoEvento(db: Banco, at: AtSync, comTitulo = true): EventoGoogle {
  const nomes = at.procs ? (JSON.parse(at.procs) as string[]) : [];
  const rotulo = rotuloProcedimentos(nomes);
  return {
    id: at.google_id ?? at.id,
    ...(comTitulo ? { summary: rotulo ? `${at.cliente_nome} (${rotulo})` : at.cliente_nome, description: `Marcado pelo app ${APP.nome}.` } : {}),
    start: { dateTime: semMs(at.inicio), timeZone: APP.fuso },
    end: { dateTime: semMs(at.fim), timeZone: APP.fuso },
    transparency: 'opaque',
    status: 'confirmed',
    extendedProperties: { private: propriedades(db, at) },
  };
}

/** Num evento dela transformado em atendimento, o app só mexe no horário (e marca que está ligado). */
function mudancasConvertido(db: Banco, at: AtSync, restaurar: boolean): Partial<EventoGoogle> {
  return {
    start: { dateTime: semMs(at.inicio), timeZone: APP.fuso },
    end: { dateTime: semMs(at.fim), timeZone: APP.fuso },
    extendedProperties: { private: propriedades(db, at) },
    ...(restaurar ? { status: 'confirmed' as const } : {}),
  };
}

function ehNosso(db: Banco, at: AtSync, ev: EventoGoogle): boolean {
  const p = ev.extendedProperties?.private;
  if (p?.encaixeId === at.id && p.encaixeMundo === idDoMundo(db)) return true;
  return !!at.convertido && ev.id === at.google_id;
}

/* ------------------------------------------------------------------ avisos */

function avisar(db: Banco, texto: string, agoraMs: number): void {
  db.prepare('INSERT INTO avisos (texto, criado_em) VALUES (?, ?)').run(texto, isoDe(agoraMs));
}

/** "quinta às 14h", "amanhã às 9h30" */
function quando(iso: string, agoraMs: number): string {
  const l = paraLocal(Date.parse(iso));
  return `${fraseDia(l.data, paraLocal(agoraMs).data)} às ${hh(l.min)}`;
}

/* ------------------------------------------------------------------ puxar */

/** Um evento ligado a um atendimento do app. Devolve true se mudou algo que ela vê. */
function aplicarNoAtendimento(a: Alvo, at: AtSync, ev: EventoGoogle, conflito: boolean): boolean {
  const db = a.db;
  const agora = isoDe(a.agoraMs);
  if (ev.status === 'cancelled' || semEfeito(ev)) {
    if (at.convertido) db.prepare('DELETE FROM eventos_google WHERE google_id = ?').run(ev.id);
    if (at.status === 'marcado') {
      db.prepare(`UPDATE atendimentos SET status = 'cancelado', google_etag = NULL, google_inicio = NULL, google_fim = NULL,
        google_sync = 'ok', google_erro = NULL, atualizado_em = ? WHERE id = ?`).run(agora, at.id);
      avisar(db, `${at.cliente_nome}, ${quando(at.inicio, a.agoraMs)}: foi apagado no Google Agenda e saiu da agenda.`, a.agoraMs);
      return true;
    }
    // cancelado aqui também, ou já aconteceu (o histórico fica): só deixa de acompanhar o evento
    db.prepare(`UPDATE atendimentos SET google_etag = NULL, google_sync = ?, google_erro = NULL WHERE id = ?`)
      .run(at.status === 'cancelado' ? 'ok' : 'local', at.id);
    return false;
  }
  const h = horarioDoEvento(ev);
  db.prepare('UPDATE atendimentos SET google_etag = ?, google_agenda = COALESCE(google_agenda, ?) WHERE id = ?').run(ev.etag ?? null, a.agenda, at.id);
  if (!h || h.diaInteiro) {
    db.prepare("UPDATE atendimentos SET google_sync = 'ok', google_erro = NULL WHERE id = ?").run(at.id);
    return false; // virou evento de dia inteiro: fica o horário do app
  }
  db.prepare('UPDATE atendimentos SET google_inicio = ?, google_fim = ? WHERE id = ?').run(h.inicio, h.fim, at.id);
  if (at.convertido) {
    db.prepare('UPDATE eventos_google SET etag = ?, titulo = ?, inicio = ?, fim = ?, atualizado = ? WHERE google_id = ?')
      .run(ev.etag ?? null, ev.summary ?? null, h.inicio, h.fim, ev.updated ?? agora, ev.id);
  }
  if (at.status === 'marcado' && (h.inicio !== at.inicio || h.fim !== at.fim)) {
    db.prepare("UPDATE atendimentos SET inicio = ?, fim = ?, google_sync = 'ok', google_erro = NULL, atualizado_em = ? WHERE id = ?")
      .run(h.inicio, h.fim, agora, at.id);
    avisar(db, conflito
      ? `${at.cliente_nome} foi mudada no app e no Google Agenda ao mesmo tempo. Ficou o horário do Google: ${quando(h.inicio, a.agoraMs)}.`
      : `${at.cliente_nome} mudou de horário no Google Agenda: agora é ${quando(h.inicio, a.agoraMs)}.`, a.agoraMs);
    return true;
  }
  db.prepare("UPDATE atendimentos SET google_sync = 'ok', google_erro = NULL WHERE id = ?").run(at.id);
  return false;
}

/** Aplica um evento que chegou do Google. Devolve true se mudou algo que ela vê. */
function aplicarEvento(a: Alvo, ev: EventoGoogle, mundoId: string): boolean {
  const db = a.db;
  let atId = (db.prepare('SELECT id FROM atendimentos WHERE google_id = ?').get(ev.id) as { id: string } | undefined)?.id;
  const p = ev.extendedProperties?.private;
  if (!atId && p?.encaixeId && p.encaixeMundo === mundoId) {
    // evento nosso que o app não chegou a ligar (resposta perdida no caminho)
    const dono = db.prepare('SELECT id FROM atendimentos WHERE id = ? AND google_id IS NULL').get(p.encaixeId) as { id: string } | undefined;
    if (dono) {
      db.prepare('UPDATE atendimentos SET google_id = ?, google_agenda = ? WHERE id = ?').run(ev.id, a.agenda, dono.id);
      atId = dono.id;
    }
  }
  if (atId) {
    // o app ainda vai gravar uma mudança dele: quem resolve é o envio (com a regra da edição simultânea)
    if (db.prepare('SELECT 1 FROM fila_google WHERE atendimento_id = ?').get(atId)) return false;
    const at = lerAt(db, atId);
    return at ? aplicarNoAtendimento(a, at, ev, false) : false;
  }
  // compromisso dela (ou evento de outro mundo, que aqui é só um compromisso)
  if (ev.status === 'cancelled' || semEfeito(ev)) {
    return db.prepare('DELETE FROM eventos_google WHERE google_id = ? AND atendimento_id IS NULL').run(ev.id).changes > 0;
  }
  const h = horarioDoEvento(ev);
  if (!h) return false;
  db.prepare(`INSERT INTO eventos_google (google_id, etag, titulo, inicio, fim, data_ini, data_fim, dia_inteiro, livre, recorrente, origem, atendimento_id, atualizado)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'google', NULL, ?)
    ON CONFLICT(google_id) DO UPDATE SET etag = excluded.etag, titulo = excluded.titulo, inicio = excluded.inicio, fim = excluded.fim,
      data_ini = excluded.data_ini, data_fim = excluded.data_fim, dia_inteiro = excluded.dia_inteiro, livre = excluded.livre,
      recorrente = excluded.recorrente, atualizado = excluded.atualizado`)
    .run(
      ev.id, ev.etag ?? null, ev.summary ?? null,
      h.diaInteiro ? null : h.inicio, h.diaInteiro ? null : h.fim,
      h.diaInteiro ? h.dataIni : null, h.diaInteiro ? h.dataFim : null,
      h.diaInteiro ? 1 : 0, ev.transparency === 'transparent' ? 1 : 0, ev.recurringEventId ? 1 : 0, ev.updated ?? isoDe(a.agoraMs),
    );
  return true;
}

/**
 * Depois de uma sincronização completa: some o que não veio (dentro da janela).
 * Atendimentos do app que deviam estar na agenda e não estão voltam para lá.
 */
function conferirCompleta(a: Alvo, vistos: Set<string>, deMs: number, ateMs: number): void {
  const db = a.db;
  const de = isoDe(deMs);
  const ate = isoDe(ateMs);
  const dataDe = paraLocal(deMs).data;
  const dataAte = paraLocal(ateMs).data;
  const antigos = db.prepare(`SELECT google_id FROM eventos_google WHERE origem = 'google' AND atendimento_id IS NULL AND
    ((dia_inteiro = 0 AND inicio < ? AND fim > ?) OR (dia_inteiro = 1 AND data_ini < ? AND data_fim > ?))`).all(ate, de, dataAte, dataDe) as { google_id: string }[];
  const apagar = db.prepare('DELETE FROM eventos_google WHERE google_id = ?');
  for (const e of antigos) if (!vistos.has(e.google_id)) apagar.run(e.google_id);

  const agora = isoDe(a.agoraMs);
  const faltando = db.prepare(`SELECT id, google_id FROM atendimentos WHERE status = 'marcado' AND convertido = 0 AND google_sync = 'ok'
    AND google_id IS NOT NULL AND fim > ? AND inicio < ? AND COALESCE(google_agenda, ?) = ?`).all(agora, ate, a.agenda, a.agenda) as { id: string; google_id: string }[];
  for (const f of faltando) {
    if (vistos.has(f.google_id) || db.prepare('SELECT 1 FROM fila_google WHERE atendimento_id = ?').get(f.id)) continue;
    db.prepare(`INSERT INTO fila_google (atendimento_id, acao, tentativas, proxima_em, criado_em, versao) VALUES (?, 'criar', 0, ?, ?, 1)`).run(f.id, agora, agora);
    db.prepare("UPDATE atendimentos SET google_sync = 'pendente' WHERE id = ?").run(f.id);
  }
}

async function puxar(a: Alvo): Promise<number> {
  const db = a.db;
  const mundoId = idDoMundo(db);
  let token = lerConfig(db, 'google_sync_token');
  let vistos: Set<string> | null = token ? null : new Set();
  const deMs = a.agoraMs - JANELA_PASSADO;
  const ateMs = a.agoraMs + JANELA_FUTURO;
  let pagina: string | undefined;
  let aplicados = 0;
  for (let voltas = 0; voltas < 200; voltas++) {
    let r;
    try {
      r = await a.google.listarEventos(a.agenda, token ? { syncToken: token, pageToken: pagina } : { timeMin: isoDe(deMs), timeMax: isoDe(ateMs), pageToken: pagina });
    } catch (e) {
      if (e instanceof ErroGoogle && e.status === 410 && token) {
        // o syncToken venceu: começa do zero
        gravarConfig(db, 'google_sync_token', null);
        token = null;
        vistos = new Set();
        pagina = undefined;
        continue;
      }
      if (e instanceof ErroGoogle && (e.status === 404 || (e.status === 403 && !e.temporario))) throw new ErroAgendaSumiu(e.message);
      throw e;
    }
    db.transaction(() => {
      for (const ev of r.itens) {
        vistos?.add(ev.id);
        if (aplicarEvento(a, ev, mundoId)) aplicados++;
      }
    })();
    if (r.proximaPagina) {
      pagina = r.proximaPagina;
      continue;
    }
    db.transaction(() => {
      if (vistos) conferirCompleta(a, vistos, deMs, ateMs);
      if (r.proximoSyncToken) gravarConfig(db, 'google_sync_token', r.proximoSyncToken);
    })();
    break;
  }
  return aplicados;
}

/* ------------------------------------------------------------------ empurrar */

type Resultado =
  | { tipo: 'gravado'; ev: EventoGoogle; agenda: string }
  | { tipo: 'google_vence'; ev: EventoGoogle }
  | { tipo: 'soltar'; aviso: string };

function erroCom(e: unknown, ...status: number[]): boolean {
  return e instanceof ErroGoogle && status.includes(e.status);
}

async function apagarSeExistir(google: ClienteGoogle, agenda: string, id: string): Promise<void> {
  try {
    await google.apagarEvento(agenda, id);
  } catch (e) {
    if (!erroCom(e, 404, 410)) throw e;
  }
}

async function criar(a: Alvo, at: AtSync): Promise<Resultado> {
  if (at.convertido) return atualizarConvertido(a, at, true);
  const id = at.google_id ?? at.id;
  // grava o id antes de enviar: se a resposta se perder, o app sabe que o evento pode existir
  a.db.prepare('UPDATE atendimentos SET google_id = ?, google_agenda = ? WHERE id = ?').run(id, a.agenda, at.id);
  const corpo = corpoDoEvento(a.db, { ...at, google_id: id });
  try {
    return { tipo: 'gravado', ev: await a.google.inserirEvento(a.agenda, corpo), agenda: a.agenda };
  } catch (e) {
    if (!erroCom(e, 409)) throw e;
  }
  // já existe (resposta perdida antes, ou um evento apagado que o Google ainda guarda): se é nosso, volta a valer
  const existente = await a.google.obterEvento(a.agenda, id);
  if (!ehNosso(a.db, at, existente)) throw new ErroGoogle(409, 'Já existe outro evento com esse código no Google Agenda.');
  const { id: _id, ...mudancas } = corpo;
  void _id;
  return { tipo: 'gravado', ev: await a.google.alterarEvento(a.agenda, id, mudancas, existente.etag), agenda: a.agenda };
}

async function atualizar(a: Alvo, at: AtSync, repetiu = false): Promise<Resultado> {
  if (at.convertido) return atualizarConvertido(a, at, false);
  const id = at.google_id!;
  let agenda = at.google_agenda ?? a.agenda;
  let etag = at.google_etag;
  if (agenda !== a.agenda) {
    // ela trocou de agenda: leva o evento para a nova, com o mesmo id
    try {
      etag = (await a.google.moverEvento(agenda, id, a.agenda)).etag ?? null;
    } catch (e) {
      if (!erroCom(e, 404, 410)) throw e;
      return criar(a, at);
    }
    agenda = a.agenda;
    a.db.prepare('UPDATE atendimentos SET google_agenda = ?, google_etag = ? WHERE id = ?').run(agenda, etag, at.id);
  }
  // depois de uma edição dela no Google (412 com o mesmo horário), não mexe no título que ela pode ter mudado
  const { id: _id, ...mudancas } = corpoDoEvento(a.db, at, !repetiu);
  void _id;
  try {
    return { tipo: 'gravado', ev: await a.google.alterarEvento(agenda, id, mudancas, etag), agenda };
  } catch (e) {
    if (erroCom(e, 404, 410)) return criar(a, { ...at, google_agenda: agenda });
    if (!erroCom(e, 412) || repetiu) throw e;
  }
  // 412: mudou no Google desde a última vez que o app viu
  const atual = await a.google.obterEvento(agenda, id);
  if (atual.status !== 'cancelled' && mesmoHorario(atual, at.google_inicio, at.google_fim)) {
    return atualizar(a, { ...at, google_etag: atual.etag ?? null, google_agenda: agenda }, true);
  }
  return { tipo: 'google_vence', ev: atual };
}

async function atualizarConvertido(a: Alvo, at: AtSync, restaurar: boolean): Promise<Resultado> {
  const agenda = at.google_agenda ?? a.agenda;
  const id = at.google_id!;
  const mudancas = mudancasConvertido(a.db, at, restaurar);
  try {
    return { tipo: 'gravado', ev: await a.google.alterarEvento(agenda, id, mudancas, restaurar ? null : at.google_etag), agenda };
  } catch (e) {
    if (erroCom(e, 404, 410)) return { tipo: 'soltar', aviso: `${at.cliente_nome}, ${quando(at.inicio, a.agoraMs)}: o evento não está mais no Google Agenda. Ficou só no app.` };
    if (!erroCom(e, 412)) throw e;
  }
  const atual = await a.google.obterEvento(agenda, id);
  if (atual.status !== 'cancelled' && mesmoHorario(atual, at.google_inicio, at.google_fim)) {
    return { tipo: 'gravado', ev: await a.google.alterarEvento(agenda, id, mudancas, atual.etag), agenda };
  }
  return { tipo: 'google_vence', ev: atual };
}

/** Fecha a pendência se ela não mudou durante o envio. `efeito` recebe se a versão é a mesma e diz o estado final. */
function concluir(a: Alvo, item: ItemFila, efeito: (mesmaVersao: boolean) => 'ok' | 'local'): void {
  a.db.transaction(() => {
    const atual = a.db.prepare('SELECT versao FROM fila_google WHERE atendimento_id = ?').get(item.atendimento_id) as { versao: number } | undefined;
    const mesma = !!atual && atual.versao === item.versao;
    const final = efeito(mesma);
    if (!mesma) return; // mudou enquanto enviava: a pendência nova continua na fila
    a.db.prepare('DELETE FROM fila_google WHERE atendimento_id = ?').run(item.atendimento_id);
    a.db.prepare('UPDATE atendimentos SET google_sync = ?, google_erro = NULL WHERE id = ?').run(final, item.atendimento_id);
  })();
}

function gravarEvento(db: Banco, atId: string, ev: EventoGoogle, agenda: string): void {
  const h = horarioDoEvento(ev);
  db.prepare('UPDATE atendimentos SET google_id = ?, google_etag = ?, google_inicio = ?, google_fim = ?, google_agenda = ? WHERE id = ?')
    .run(ev.id, ev.etag ?? null, h && !h.diaInteiro ? h.inicio : null, h && !h.diaInteiro ? h.fim : null, agenda, atId);
}

async function processar(a: Alvo, item: ItemFila): Promise<void> {
  const db = a.db;
  const at = lerAt(db, item.atendimento_id);
  if (!at) {
    // desfeito logo depois de marcar: o evento (com o mesmo id) pode estar no Google
    if (item.acao === 'apagar') await apagarSeExistir(a.google, a.agenda, item.atendimento_id);
    concluir(a, item, () => 'ok');
    return;
  }
  if (at.status === 'cancelado') {
    if (at.google_id) await apagarSeExistir(a.google, at.google_agenda ?? a.agenda, at.google_id);
    concluir(a, item, () => {
      db.prepare('UPDATE atendimentos SET google_etag = NULL, google_inicio = NULL, google_fim = NULL WHERE id = ?').run(at.id);
      return 'ok';
    });
    return;
  }
  const r = item.acao === 'criar' || !at.google_id ? await criar(a, at) : await atualizar(a, at);
  concluir(a, item, mesma => {
    if (r.tipo === 'gravado') {
      if (lerAt(db, at.id)) gravarEvento(db, at.id, r.ev, r.agenda);
      return 'ok';
    }
    if (r.tipo === 'soltar') {
      if (mesma) {
        db.prepare('UPDATE atendimentos SET google_etag = NULL WHERE id = ?').run(at.id);
        avisar(db, r.aviso, a.agoraMs);
      }
      return 'local';
    }
    // edição ao mesmo tempo: fica o que está no Google
    const atual = lerAt(db, at.id);
    if (mesma && atual) aplicarNoAtendimento(a, atual, r.ev, true);
    const depois = db.prepare('SELECT google_sync FROM atendimentos WHERE id = ?').get(at.id) as { google_sync: string } | undefined;
    return depois?.google_sync === 'local' ? 'local' : 'ok';
  });
}

function textoDoErro(e: unknown): string {
  if (e instanceof ErroGoogle) {
    if (e.status === 0) return 'sem conexão com o Google';
    if (e.temporario) return 'o Google não respondeu';
    if (e.status === 403) return 'sem permissão nessa agenda';
    return 'o Google recusou a gravação';
  }
  return 'erro inesperado';
}

/** Uma gravação falhou: tenta de novo mais tarde. Depois de 3 falhas (ou um erro que não passa sozinho), mostra o erro. */
function adiar(a: Alvo, item: ItemFila, e: unknown): void {
  const temporario = !(e instanceof ErroGoogle) || e.temporario || e.status === 409 || e.status === 412;
  const n = item.tentativas + 1;
  const espera = temporario ? ESPERAS_MIN[Math.min(n, ESPERAS_MIN.length) - 1] : ESPERAS_MIN[ESPERAS_MIN.length - 1];
  const texto = textoDoErro(e);
  a.db.transaction(() => {
    const existe = a.db.prepare('SELECT 1 FROM atendimentos WHERE id = ?').get(item.atendimento_id);
    if (!existe && n >= 5) {
      a.db.prepare('DELETE FROM fila_google WHERE atendimento_id = ? AND versao = ?').run(item.atendimento_id, item.versao);
      return;
    }
    const r = a.db.prepare('UPDATE fila_google SET tentativas = ?, proxima_em = ?, ultimo_erro = ? WHERE atendimento_id = ? AND versao = ?')
      .run(n, isoDe(a.agoraMs + espera * 60000), texto, item.atendimento_id, item.versao);
    if (r.changes && (!temporario || n >= 3)) {
      a.db.prepare("UPDATE atendimentos SET google_sync = 'erro', google_erro = ? WHERE id = ?").run(texto, item.atendimento_id);
    }
  })();
}

async function empurrar(a: Alvo): Promise<{ feitos: number; falhas: number }> {
  const ids = a.db.prepare('SELECT atendimento_id FROM fila_google WHERE proxima_em <= ? ORDER BY criado_em LIMIT 100').all(isoDe(a.agoraMs)) as { atendimento_id: string }[];
  let feitos = 0;
  let falhas = 0;
  for (const { atendimento_id } of ids) {
    const item = a.db.prepare('SELECT atendimento_id, acao, tentativas, versao FROM fila_google WHERE atendimento_id = ?').get(atendimento_id) as ItemFila | undefined;
    if (!item) continue;
    try {
      await processar(a, item);
      feitos++;
    } catch (e) {
      if (e instanceof ErroReconectar) throw e;
      registrarErro('google:enviar', e, { acao: item.acao });
      adiar(a, item, e);
      falhas++;
      if (erroCom(e, 0)) throw e; // sem conexão: para por aqui
    }
  }
  return { feitos, falhas };
}

/* ------------------------------------------------------------------ rodada */

/** Envia o que está na fila e depois traz as mudanças do Google. Nunca lança erro. */
export async function sincronizar(a: Alvo): Promise<ResultadoSync> {
  const r: ResultadoSync = { ok: false, enviados: 0, recebidos: 0, erro: null };
  let falhas = 0;
  try {
    const e = await empurrar(a);
    r.enviados = e.feitos;
    falhas = e.falhas;
    r.recebidos = await puxar(a);
    gravarConfig(a.db, 'google_ultima_sync', isoDe(a.agoraMs));
    r.ok = true;
  } catch (e) {
    r.erro = e instanceof ErroReconectar ? 'reconectar'
      : e instanceof ErroAgendaSumiu ? 'agenda'
      : e instanceof ErroGoogle && e.temporario ? 'rede'
      : 'google';
    if (r.erro === 'google') registrarErro('google:sync', e);
  }
  // avisa a tela que vale buscar de novo (só quando algo mudou)
  try {
    if (r.enviados || r.recebidos || falhas) gravarConfig(a.db, 'google_mudou', isoDe(a.agoraMs));
  } catch {
    // banco fechado (a demonstração foi refeita no meio): nada a fazer
  }
  return r;
}

interface Trava {
  atual: Promise<ResultadoSync> | null;
  seguinte: Promise<ResultadoSync> | null;
  ultimaTentativa: number;
}
const g = globalThis as unknown as { __encaixeSync?: Record<Mundo, Trava> };
const travas: Record<Mundo, Trava> = g.__encaixeSync ?? (g.__encaixeSync = {
  demo: { atual: null, seguinte: null, ultimaTentativa: 0 },
  real: { atual: null, seguinte: null, ultimaTentativa: 0 },
});

const SEM_RODADA: ResultadoSync = { ok: false, enviados: 0, recebidos: 0, erro: null };

async function rodada(mundo: Mundo): Promise<ResultadoSync> {
  try {
    if (!googleConfigurado()) return SEM_RODADA;
    const sis = bancoDoSistema();
    const c = lerConexao(mundo, sis);
    if (!c?.calendario_id || c.estado !== 'ok') return SEM_RODADA;
    const db = bancoDoMundo(mundo);
    const r = await sincronizar({ db, google: clienteHttp(provedorDeToken(mundo, sis)), agenda: c.calendario_id, agoraMs: agoraDoMundo(db, mundo) });
    if (r.erro === 'reconectar') marcarReconectar(mundo, sis);
    if (r.erro === 'agenda') {
      sis.prepare('UPDATE conexoes_google SET calendario_id = NULL, calendario_nome = NULL, erro = ? WHERE mundo = ?')
        .run('A agenda escolhida não está mais disponível. Escolha outra.', mundo);
    }
    if (r.enviados || r.recebidos || r.erro) registrar('google:sync', { mundo, enviados: r.enviados, recebidos: r.recebidos, erro: r.erro });
    return r;
  } catch (e) {
    registrarErro('google:sync', e, { mundo });
    return { ...SEM_RODADA, erro: 'google' };
  }
}

/** Uma rodada por vez em cada mundo; pedidos durante uma rodada viram uma única rodada seguinte. */
function agendar(mundo: Mundo): Promise<ResultadoSync> {
  const t = travas[mundo];
  if (!t.atual) {
    t.ultimaTentativa = Date.now();
    t.atual = rodada(mundo).finally(() => {
      t.atual = null;
    });
    return t.atual;
  }
  t.seguinte ??= t.atual.then(() => {
    t.seguinte = null;
    return agendar(mundo);
  });
  return t.seguinte;
}

export function sincronizando(mundo: Mundo): boolean {
  return !!travas[mundo].atual;
}

/** Depois de uma mudança: se há algo para gravar, envia em segundo plano (a resposta não espera). */
export function depoisDeMudar(mundo: Mundo): void {
  try {
    if (!sincronizaComGoogle(mundo)) return;
    const db = bancoDoMundo(mundo);
    if (!db.prepare('SELECT 1 FROM fila_google WHERE proxima_em <= ? LIMIT 1').get(isoDe(agoraDoMundo(db, mundo)))) return;
    void agendar(mundo);
  } catch (e) {
    registrarErro('google:agendar', e, { mundo });
  }
}

/** Ao abrir ou voltar para o app (e a cada minuto com ele aberto): sincroniza se a última tentativa foi há mais de 30 s. */
export function sincronizarSePreciso(mundo: Mundo): void {
  const t = travas[mundo];
  if (t.atual || Date.now() - t.ultimaTentativa < INTERVALO_MINIMO_MS) return;
  if (!sincronizaComGoogle(mundo)) return;
  void agendar(mundo);
}

/** "Sincronizar agora": tenta de novo o que estava esperando e aguarda o resultado. */
export async function sincronizarAgora(mundo: Mundo): Promise<ResultadoSync> {
  const db = bancoDoMundo(mundo);
  tentarDeNovo(db, agoraDoMundo(db, mundo));
  return agendar(mundo);
}

/** Espera a rodada em andamento terminar (antes de trocar de agenda ou desconectar). */
export async function esperarRodada(mundo: Mundo): Promise<void> {
  const t = travas[mundo];
  await (t.seguinte ?? t.atual ?? Promise.resolve(SEM_RODADA));
}
