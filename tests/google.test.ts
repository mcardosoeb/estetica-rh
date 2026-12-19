/**
 * Sincronização com o Google Agenda, testada contra um Google de mentira (tests/google-falso.ts).
 * Criar, mover e apagar nos dois sentidos; sem repetir evento; edição ao mesmo tempo; token vencido;
 * dia inteiro, "disponível", repetição e fuso; falhas de rede; e o evento dela nunca apagado sem ação clara.
 */
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deLocal } from '@/lib/tempo';
import { cancelar, criarAtendimento, criarCliente, desfazerMarcacao, finalizar, iniciar, remarcar, restaurar, salvarProcedimento } from '@/servidor/acoes';
import { diaLivre, montarDia, obterAtendimento } from '@/servidor/agenda';
import { ambiente } from '@/servidor/ambiente';
import { bancoEmMemoria, idDoMundo, lerConfig, sistemaEmMemoria, type Banco } from '@/servidor/banco';
import { clienteHttp, ErroGoogle, ErroReconectar } from '@/servidor/google/api';
import { escolherAgenda } from '@/servidor/google/escolha';
import { tentarDeNovo } from '@/servidor/google/fila';
import { consumirEstado, iniciarAutorizacao, lerIdToken, salvarConexao } from '@/servidor/google/oauth';
import { sincronizar } from '@/servidor/google/sincronizar';
import { novoId } from '@/servidor/ids';
import { GoogleFalso } from './google-falso';

const AGENDA = 'principal@agenda';
/** Quarta-feira. "Agora" começa às 8h. */
const DIA = '2026-12-16';
const h = (hora: number, min = 0) => hora * 60 + min;
const em = (min: number, data = DIA) => deLocal(data, min);
const MIN = 60000;

let db: Banco;
let google: GoogleFalso;
let agora: number;
let limpeza: string;
let carla: string;

const sync = (agenda = AGENDA) => sincronizar({ db, google, agenda, agoraMs: agora });
const fila = () => db.prepare('SELECT * FROM fila_google').all() as { atendimento_id: string; acao: string; tentativas: number }[];
const avisos = () => (db.prepare('SELECT texto FROM avisos ORDER BY id').all() as { texto: string }[]).map(a => a.texto);

beforeEach(() => {
  ambiente.chaveCriptografia = randomBytes(32).toString('base64');
  ambiente.googleClientId = 'cliente-teste.apps.googleusercontent.com';
  db = bancoEmMemoria();
  google = new GoogleFalso(AGENDA);
  agora = em(h(8));
  limpeza = salvarProcedimento(db, { nome: 'Limpeza de pele', preco: 18000, tempoMedio: 60 }, agora);
  carla = criarCliente(db, 'Carla Mendes', null, agora);
});

function marcar(inicio: number, duracao = 60, extra: { data?: string; googleId?: string } = {}) {
  const r = criarAtendimento(db, 'real', {
    id: novoId(), clienteId: carla, procedimentos: [limpeza], data: extra.data ?? DIA, inicio, duracao, forcar: true, googleId: extra.googleId,
  }, agora, true);
  return r.atendimento;
}

describe('do app para o Google', () => {
  it('cria o evento com o id do atendimento, propriedades privadas e sem convidados', async () => {
    const a = marcar(h(14));
    expect(a.google).toBe('pendente');
    const r = await sync();
    expect(r).toMatchObject({ ok: true, enviados: 1 });
    const ev = google.ver(AGENDA, a.id)!;
    expect(ev.summary).toBe('Carla Mendes (Limpeza de pele)');
    expect(ev.start).toEqual({ dateTime: '2026-12-16T17:00:00Z', timeZone: 'America/Sao_Paulo' });
    expect(ev.end?.dateTime).toBe('2026-12-16T18:00:00Z');
    expect(ev.extendedProperties?.private).toEqual({ encaixe: '1', encaixeId: a.id, encaixeMundo: idDoMundo(db) });
    expect(ev).not.toHaveProperty('attendees');
    expect(obterAtendimento(db, a.id)!.google).toBe('ok');
    expect(fila()).toHaveLength(0);
    // o próprio evento não volta como compromisso nem é criado de novo
    await sync();
    expect(google.ativos(AGENDA)).toHaveLength(1);
    expect(montarDia(db, DIA, agora).compromissos).toHaveLength(0);
    expect(google.contar('inserir')).toBe(1);
  });

  it('não repete o evento quando a resposta se perde no caminho', async () => {
    const a = marcar(h(14));
    google.falhas.push({ metodo: 'inserir', status: 0, depoisDeGravar: true });
    const r1 = await sync();
    expect(r1.erro).toBe('rede');
    expect(obterAtendimento(db, a.id)!.google).toBe('pendente');
    expect(google.ativos(AGENDA)).toHaveLength(1);
    // antes da nova tentativa, o puxar vê o evento e não o transforma em compromisso
    await sync();
    expect(montarDia(db, DIA, agora).compromissos).toHaveLength(0);
    agora += 2 * MIN;
    const r2 = await sync();
    expect(r2.ok).toBe(true);
    expect(google.ativos(AGENDA)).toHaveLength(1);
    expect(obterAtendimento(db, a.id)!.google).toBe('ok');
  });

  it('remarcar muda o horário no Google', async () => {
    const a = marcar(h(14));
    await sync();
    remarcar(db, a.id, { data: DIA, inicio: h(15, 30), duracao: 45 }, agora);
    await sync();
    const ev = google.ver(AGENDA, a.id)!;
    expect(ev.start?.dateTime).toBe('2026-12-16T18:30:00Z');
    expect(ev.end?.dateTime).toBe('2026-12-16T19:15:00Z');
    expect(google.ativos(AGENDA)).toHaveLength(1);
  });

  it('cancelar apaga o evento; desfazer o cancelamento traz o mesmo evento de volta', async () => {
    const a = marcar(h(14));
    await sync();
    const foto = cancelar(db, a.id, agora);
    await sync();
    expect(google.ver(AGENDA, a.id)!.status).toBe('cancelled');
    expect(obterAtendimento(db, a.id)!.google).toBe('ok');
    restaurar(db, a.id, foto, agora, true);
    await sync();
    expect(google.ver(AGENDA, a.id)!.status).toBe('confirmed');
    expect(google.ativos(AGENDA)).toHaveLength(1);
  });

  it('Desfazer logo depois de marcar apaga o evento que já tinha ido', async () => {
    const a = marcar(h(14));
    await sync();
    desfazerMarcacao(db, a.id, agora);
    expect(obterAtendimento(db, a.id)).toBeNull();
    await sync();
    expect(google.ver(AGENDA, a.id)!.status).toBe('cancelled');
    expect(fila()).toHaveLength(0);
  });

  it('Desfazer antes de ir ao Google nem chama o Google', async () => {
    const a = marcar(h(14));
    desfazerMarcacao(db, a.id, agora);
    await sync();
    expect(google.contar('inserir')).toBe(0);
    expect(google.contar('apagar')).toBe(0);
  });

  it('uma mudança feita durante o envio não se perde', async () => {
    const a = marcar(h(14));
    google.durante = () => cancelar(db, a.id, agora);
    await sync();
    // criou e, como ela cancelou no meio, a pendência de apagar continua
    expect(fila()).toMatchObject([{ atendimento_id: a.id, acao: 'apagar' }]);
    await sync();
    expect(google.ver(AGENDA, a.id)!.status).toBe('cancelled');
    expect(fila()).toHaveLength(0);
  });

  it('falha de rede: fica pendente, tenta de novo com espera e mostra erro depois de 3 falhas', async () => {
    const a = marcar(h(14));
    google.falhas.push({ metodo: 'inserir', status: 503 }, { metodo: 'inserir', status: 503 }, { metodo: 'inserir', status: 503 });
    await sync();
    expect(obterAtendimento(db, a.id)!.google).toBe('pendente');
    await sync(); // ainda esperando: não tenta
    expect(google.contar('inserir')).toBe(1);
    agora += 1 * MIN;
    await sync();
    agora += 5 * MIN;
    await sync();
    const depois = obterAtendimento(db, a.id)!;
    expect(depois.google).toBe('erro');
    expect(depois.googleErro).toBe('o Google não respondeu');
    expect(google.ativos(AGENDA)).toHaveLength(0);
    // "Tentar de novo"
    tentarDeNovo(db, agora);
    await sync();
    expect(obterAtendimento(db, a.id)!.google).toBe('ok');
    expect(google.ativos(AGENDA)).toHaveLength(1);
  });

  it('sem internet, para na primeira falha e não mexe nas outras pendências', async () => {
    marcar(h(10));
    marcar(h(14));
    google.falhas.push({ metodo: 'inserir', status: 0 });
    const r = await sync();
    expect(r.erro).toBe('rede');
    expect(fila().map(f => f.tentativas).sort()).toEqual([0, 1]);
  });

  it('autorização vencida avisa para conectar de novo', async () => {
    marcar(h(14));
    google.inserirEvento = async () => {
      throw new ErroReconectar('venceu');
    };
    const r = await sync();
    expect(r.erro).toBe('reconectar');
    expect(fila()).toHaveLength(1);
  });
});

describe('do Google para o app', () => {
  it('ela mudou o horário no Google: o app segue e avisa', async () => {
    const a = marcar(h(14));
    await sync();
    google.alterarDireto(AGENDA, a.id, { start: { dateTime: '2026-12-16T16:00:00-03:00' }, end: { dateTime: '2026-12-16T17:00:00-03:00' } });
    const r = await sync();
    expect(r.recebidos).toBe(1);
    const depois = obterAtendimento(db, a.id)!;
    expect([depois.inicio, depois.fim]).toEqual([h(16), h(17)]);
    expect(avisos()).toEqual(['Carla Mendes mudou de horário no Google Agenda: agora é hoje às 16h.']);
  });

  it('ela apagou no Google: o atendimento sai da agenda e fica o aviso', async () => {
    const a = marcar(h(14));
    await sync();
    google.apagarDireto(AGENDA, a.id);
    await sync();
    expect(obterAtendimento(db, a.id)!.status).toBe('cancelado');
    expect(avisos()[0]).toBe('Carla Mendes, hoje às 14h: foi apagado no Google Agenda e saiu da agenda.');
    expect(google.contar('apagar')).toBe(0);
  });

  it('apagar no Google um atendimento que já aconteceu não mexe no histórico', async () => {
    const a = marcar(h(9));
    await sync();
    iniciar(db, a.id, em(h(9)));
    finalizar(db, a.id, { valor: 18000, pagamento: 'pix' }, em(h(10)));
    google.apagarDireto(AGENDA, a.id);
    agora = em(h(11));
    await sync();
    const depois = obterAtendimento(db, a.id)!;
    expect(depois.status).toBe('finalizado');
    expect(depois.google).toBe('local');
  });

  it('edição ao mesmo tempo nos dois lados: fica o horário do Google', async () => {
    const a = marcar(h(14));
    await sync();
    google.alterarDireto(AGENDA, a.id, { start: { dateTime: '2026-12-16T16:00:00-03:00' }, end: { dateTime: '2026-12-16T17:00:00-03:00' } });
    remarcar(db, a.id, { data: DIA, inicio: h(15), duracao: 60 }, agora);
    await sync();
    const depois = obterAtendimento(db, a.id)!;
    expect([depois.inicio, depois.fim]).toEqual([h(16), h(17)]);
    expect(google.ver(AGENDA, a.id)!.start?.dateTime).toBe('2026-12-16T16:00:00-03:00');
    expect(avisos()[0]).toContain('ao mesmo tempo. Ficou o horário do Google: hoje às 16h.');
    expect(fila()).toHaveLength(0);
  });

  it('se ela só mudou o título no Google, a remarcação do app vale e o título dela fica', async () => {
    const a = marcar(h(14));
    await sync();
    google.alterarDireto(AGENDA, a.id, { summary: 'Carla (trazer toalha)' });
    remarcar(db, a.id, { data: DIA, inicio: h(15), duracao: 60 }, agora);
    await sync();
    const ev = google.ver(AGENDA, a.id)!;
    expect(ev.start?.dateTime).toBe('2026-12-16T18:00:00Z');
    expect(ev.summary).toBe('Carla (trazer toalha)');
    expect(obterAtendimento(db, a.id)!.inicio).toBe(h(15));
  });

  it('compromissos dela aparecem: com hora, dia inteiro, disponível, repetidos e em outro fuso', async () => {
    google.criarDireto(AGENDA, { id: 'dentista1', summary: 'Dentista', start: { dateTime: '2026-12-16T10:00:00-03:00' }, end: { dateTime: '2026-12-16T11:00:00-03:00' } });
    google.criarDireto(AGENDA, { id: 'viagem1', summary: 'Viagem', start: { date: '2026-12-17' }, end: { date: '2026-12-18' } });
    google.criarDireto(AGENDA, { id: 'lembrete1', summary: 'Ligar fornecedor', transparency: 'transparent', start: { dateTime: '2026-12-16T15:00:00-03:00' }, end: { dateTime: '2026-12-16T15:30:00-03:00' } });
    google.criarDireto(AGENDA, { id: 'pilates1_20261216', summary: 'Pilates', recurringEventId: 'pilates1', start: { dateTime: '2026-12-16T07:00:00-03:00' }, end: { dateTime: '2026-12-16T08:00:00-03:00' } });
    google.criarDireto(AGENDA, { id: 'lima1', summary: 'Chamada', start: { dateTime: '2026-12-16T14:00:00-05:00', timeZone: 'America/Lima' }, end: { dateTime: '2026-12-16T14:30:00-05:00' } });
    google.criarDireto(AGENDA, { id: 'local1', eventType: 'workingLocation', start: { date: '2026-12-16' }, end: { date: '2026-12-17' } });
    google.criarDireto(AGENDA, { id: 'recusado1', summary: 'Convite', attendees: [{ self: true, responseStatus: 'declined' }], start: { dateTime: '2026-12-16T16:00:00-03:00' }, end: { dateTime: '2026-12-16T17:00:00-03:00' } });
    await sync();
    const dia = montarDia(db, DIA, agora);
    const porTitulo = Object.fromEntries(dia.compromissos.map(c => [c.titulo, c]));
    expect(Object.keys(porTitulo).sort()).toEqual(['Chamada', 'Dentista', 'Ligar fornecedor', 'Pilates']);
    expect([porTitulo.Dentista.inicio, porTitulo.Dentista.fim]).toEqual([h(10), h(11)]);
    expect([porTitulo.Chamada.inicio, porTitulo.Chamada.fim]).toEqual([h(16), h(16, 30)]); // 14h em Lima = 16h aqui
    expect(porTitulo['Ligar fornecedor'].livre).toBe(true);
    expect(porTitulo.Pilates.recorrente).toBe(true);
    expect(dia.diaInteiro).toEqual([]);
    expect(montarDia(db, '2026-12-17', agora).diaInteiro.map(d => d.titulo)).toEqual(['Viagem']);
    expect(montarDia(db, '2026-12-18', agora).diaInteiro).toEqual([]);
    // o dentista ocupa; o lembrete "disponível" não
    const livres = diaLivre(db, agora, DIA).livres;
    const cobre = (ini: number, fim: number) => livres.some(([a, b]) => a <= ini && b >= fim);
    expect(cobre(h(10), h(11))).toBe(false);
    expect(cobre(h(15), h(15, 30))).toBe(true);
  });

  it('compromisso mudado e apagado no Google acompanha', async () => {
    google.criarDireto(AGENDA, { id: 'dentista1', summary: 'Dentista', start: { dateTime: '2026-12-16T10:00:00-03:00' }, end: { dateTime: '2026-12-16T11:00:00-03:00' } });
    await sync();
    google.alterarDireto(AGENDA, 'dentista1', { start: { dateTime: '2026-12-16T15:00:00-03:00' }, end: { dateTime: '2026-12-16T16:00:00-03:00' } });
    await sync();
    expect(montarDia(db, DIA, agora).compromissos.map(c => c.inicio)).toEqual([h(15)]);
    google.apagarDireto(AGENDA, 'dentista1');
    await sync();
    expect(montarDia(db, DIA, agora).compromissos).toEqual([]);
  });

  it('syncToken vencido (410): sincronização completa, sem repetir nada', async () => {
    const a = marcar(h(14));
    google.criarDireto(AGENDA, { id: 'dentista1', summary: 'Dentista', start: { dateTime: '2026-12-16T10:00:00-03:00' }, end: { dateTime: '2026-12-16T11:00:00-03:00' } });
    google.criarDireto(AGENDA, { id: 'reuniao1', summary: 'Reunião', start: { dateTime: '2026-12-16T16:00:00-03:00' }, end: { dateTime: '2026-12-16T17:00:00-03:00' } });
    await sync();
    expect(lerConfig(db, 'google_sync_token')).toMatch(/^tok-/);
    // a reunião some de vez do Google enquanto o app não olhava, e o token vence
    google.sumirDireto(AGENDA, 'reuniao1');
    google.vencerToken = true;
    const r = await sync();
    expect(r.ok).toBe(true);
    expect(montarDia(db, DIA, agora).compromissos.map(c => c.titulo)).toEqual(['Dentista']);
    expect(google.ativos(AGENDA)).toHaveLength(2);
    expect(obterAtendimento(db, a.id)!.status).toBe('marcado');
  });

  it('atendimento do app que sumiu do Google numa sincronização completa volta para lá', async () => {
    const a = marcar(h(14));
    await sync();
    google.sumirDireto(AGENDA, a.id);
    google.vencerToken = true;
    await sync();
    await sync();
    expect(google.ver(AGENDA, a.id)!.status).toBe('confirmed');
    expect(obterAtendimento(db, a.id)!.status).toBe('marcado');
  });

  it('muitas páginas', async () => {
    google.tamanhoPagina = 2;
    for (let i = 0; i < 5; i++) {
      google.criarDireto(AGENDA, { id: `ev${i}aaaa`, summary: `C${i}`, start: { dateTime: `2026-12-16T1${i}:00:00-03:00` }, end: { dateTime: `2026-12-16T1${i}:30:00-03:00` } });
    }
    await sync();
    expect(montarDia(db, DIA, agora).compromissos).toHaveLength(5);
  });

  it('evento de outro mundo (ex.: a demonstração na mesma conta) é só um compromisso e nunca é alterado', async () => {
    google.criarDireto(AGENDA, {
      id: 'b'.repeat(32), summary: 'Fulana (LED axila)',
      start: { dateTime: '2026-12-16T10:00:00-03:00' }, end: { dateTime: '2026-12-16T10:15:00-03:00' },
      extendedProperties: { private: { encaixe: '1', encaixeId: 'b'.repeat(32), encaixeMundo: 'outro-mundo' } },
    });
    await sync();
    expect(montarDia(db, DIA, agora).compromissos.map(c => c.titulo)).toEqual(['Fulana (LED axila)']);
    expect(google.contar('alterar') + google.contar('apagar')).toBe(0);
  });
});

describe('evento dela transformado em atendimento', () => {
  async function transformar() {
    google.criarDireto(AGENDA, { id: 'evdela01', summary: 'Maria limpeza', description: 'nota dela', start: { dateTime: '2026-12-16T10:00:00-03:00' }, end: { dateTime: '2026-12-16T11:00:00-03:00' } });
    await sync();
    const a = marcar(h(10), 45, { googleId: 'evdela01' });
    await sync();
    return a;
  }

  it('muda só o horário e liga o evento; título e descrição dela ficam', async () => {
    const a = await transformar();
    const ev = google.ver(AGENDA, 'evdela01')!;
    expect(ev.summary).toBe('Maria limpeza');
    expect(ev.description).toBe('nota dela');
    expect(ev.end?.dateTime).toBe('2026-12-16T13:45:00Z');
    expect(ev.extendedProperties?.private?.encaixeId).toBe(a.id);
    expect(obterAtendimento(db, a.id)).toMatchObject({ convertido: true, google: 'ok' });
    expect(montarDia(db, DIA, agora).compromissos).toEqual([]);
    expect(google.ativos(AGENDA)).toHaveLength(1);
  });

  it('"Só tirar do app" nunca apaga o evento dela', async () => {
    const a = await transformar();
    desfazerMarcacao(db, a.id, agora);
    await sync();
    expect(google.ver(AGENDA, 'evdela01')!.status).toBe('confirmed');
    expect(google.contar('apagar')).toBe(0);
    expect(montarDia(db, DIA, agora).compromissos.map(c => c.titulo)).toEqual(['Maria limpeza']);
  });

  it('"Cancelar e apagar do Google" apaga, por ação dela; Desfazer traz de volta', async () => {
    const a = await transformar();
    const foto = cancelar(db, a.id, agora);
    await sync();
    expect(google.ver(AGENDA, 'evdela01')!.status).toBe('cancelled');
    restaurar(db, a.id, foto, agora, true);
    await sync();
    expect(google.ver(AGENDA, 'evdela01')!.status).toBe('confirmed');
    expect(google.ver(AGENDA, 'evdela01')!.summary).toBe('Maria limpeza');
  });

  it('se ela apagar o evento no Google, o atendimento sai da agenda', async () => {
    const a = await transformar();
    google.apagarDireto(AGENDA, 'evdela01');
    await sync();
    expect(obterAtendimento(db, a.id)!.status).toBe('cancelado');
  });
});

describe('escolher e trocar de agenda', () => {
  function conectar(sis: Banco, calendario: string | null) {
    salvarConexao(sis, 'real', { email: 'teste@exemplo.com', refresh: 'r', access: 'a', expiraMs: agora + 3600_000, escopos: [] }, agora);
    if (calendario) sis.prepare('UPDATE conexoes_google SET calendario_id = ? WHERE mundo = ?').run(calendario, 'real');
  }

  it('primeira escolha leva os próximos atendimentos que já estavam no app', async () => {
    const sis = sistemaEmMemoria();
    conectar(sis, null);
    const antes = criarAtendimento(db, 'real', { id: novoId(), clienteId: carla, procedimentos: [limpeza], data: DIA, inicio: h(14), duracao: 60 }, agora, false).atendimento;
    expect(antes.google).toBe('local');
    escolherAgenda(sis, db, 'real', { id: AGENDA, nome: 'Principal' }, agora);
    await sync();
    expect(google.ver(AGENDA, antes.id)?.status).toBe('confirmed');
  });

  it('trocar leva os próximos para a nova agenda, com o mesmo id e sem repetir', async () => {
    const NOVA = 'trabalho@agenda';
    google.agendas.set(NOVA, new Map());
    const sis = sistemaEmMemoria();
    conectar(sis, AGENDA);
    const a = marcar(h(14));
    const passado = marcar(h(9), 30, { data: '2026-12-15' });
    google.criarDireto(AGENDA, { id: 'pessoal1', summary: 'Pessoal', start: { dateTime: '2026-12-16T10:00:00-03:00' }, end: { dateTime: '2026-12-16T11:00:00-03:00' } });
    await sync();
    escolherAgenda(sis, db, 'real', { id: NOVA, nome: 'Trabalho' }, agora);
    expect(montarDia(db, DIA, agora).compromissos).toEqual([]); // os compromissos da agenda antiga saem
    await sync(NOVA);
    expect(google.ver(AGENDA, a.id)!.status).toBe('cancelled');
    expect(google.ver(NOVA, a.id)!.status).toBe('confirmed');
    expect(google.ver(AGENDA, passado.id)!.status).toBe('confirmed'); // o histórico fica onde estava
    expect(google.ver(NOVA, passado.id)).toBeUndefined();
    // remarcar depois da troca mexe na nova
    remarcar(db, a.id, { data: DIA, inicio: h(16), duracao: 60 }, agora);
    await sync(NOVA);
    expect(google.ver(NOVA, a.id)!.start?.dateTime).toBe('2026-12-16T19:00:00Z');
    expect(google.ativos(NOVA)).toHaveLength(1);
  });
});

describe('cliente HTTP do Google', () => {
  afterEach(() => vi.unstubAllGlobals());

  function responder(...respostas: { status: number; corpo?: unknown }[]) {
    const pedidos: { url: URL; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: URL, init: RequestInit) => {
      pedidos.push({ url: new URL(String(url)), init });
      const r = respostas.shift() ?? { status: 200, corpo: {} };
      return new Response(r.status === 204 ? null : JSON.stringify(r.corpo ?? {}), { status: r.status, headers: { 'content-type': 'application/json' } });
    }));
    return pedidos;
  }

  it('grava sem convites (sendUpdates=none), com If-Match e lista com syncToken sem janela', async () => {
    const pedidos = responder({ status: 200, corpo: { id: 'x1aaa' } }, { status: 200, corpo: { id: 'x1aaa' } }, { status: 200, corpo: { items: [] } });
    const c = clienteHttp(async () => 'token');
    await c.inserirEvento('agenda@x', { id: 'x1aaa', summary: 'A' });
    await c.alterarEvento('agenda@x', 'x1aaa', { summary: 'B' }, '"7"');
    await c.listarEventos('agenda@x', { syncToken: 'abc', timeMin: '2026-01-01T00:00:00Z' });
    expect(pedidos[0].url.searchParams.get('sendUpdates')).toBe('none');
    expect(JSON.parse(String(pedidos[0].init.body))).not.toHaveProperty('attendees');
    expect(pedidos[1].url.searchParams.get('sendUpdates')).toBe('none');
    expect((pedidos[1].init.headers as Record<string, string>)['if-match']).toBe('"7"');
    expect(pedidos[2].url.searchParams.get('syncToken')).toBe('abc');
    expect(pedidos[2].url.searchParams.has('timeMin')).toBe(false);
    expect(pedidos[2].url.searchParams.get('showDeleted')).toBe('true');
    expect(pedidos[2].url.searchParams.get('singleEvents')).toBe('true');
  });

  it('401 renova o token uma vez; 401 de novo pede para reconectar', async () => {
    responder({ status: 401 }, { status: 200, corpo: { items: [] } });
    const forcados: boolean[] = [];
    const c = clienteHttp(async (forcar = false) => {
      forcados.push(forcar);
      return 'token';
    });
    await c.listarEventos('a', {});
    expect(forcados).toEqual([false, true]);
    responder({ status: 401 }, { status: 401 });
    await expect(c.listarEventos('a', {})).rejects.toBeInstanceOf(ErroReconectar);
  });

  it('erros do Google viram ErroGoogle com o código (e sem rede, código 0)', async () => {
    responder({ status: 412, corpo: { error: { message: 'Precondition Failed', errors: [{ reason: 'conditionNotMet' }] } } });
    const c = clienteHttp(async () => 'token');
    await expect(c.alterarEvento('a', 'b', {}, '"1"')).rejects.toMatchObject({ status: 412, motivo: 'conditionNotMet' });
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('fetch failed');
    }));
    const erro = await c.obterEvento('a', 'b').catch(e => e);
    expect(erro).toBeInstanceOf(ErroGoogle);
    expect(erro.status).toBe(0);
    expect(erro.temporario).toBe(true);
  });
});

describe('login e conexão (OAuth)', () => {
  it('pede só o necessário, com PKCE e estado de uso único', () => {
    const sis = sistemaEmMemoria();
    const entrar = new URL(iniciarAutorizacao(sis, 'entrar', 'http://localhost:3000/api/google/retorno', agora).url);
    expect(entrar.searchParams.get('scope')).toBe('openid email');
    expect(entrar.searchParams.get('code_challenge_method')).toBe('S256');
    expect(entrar.searchParams.has('access_type')).toBe(false);
    const { url, estado } = iniciarAutorizacao(sis, 'conectar:real', 'http://localhost:3000/api/google/retorno', agora);
    const conectar = new URL(url);
    expect(conectar.searchParams.get('scope')).toBe('openid email https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events.owned');
    expect(conectar.searchParams.get('access_type')).toBe('offline');
    expect(conectar.searchParams.get('prompt')).toBe('consent');
    expect(consumirEstado(sis, estado, agora + MIN)?.proposito).toBe('conectar:real');
    expect(consumirEstado(sis, estado, agora + MIN)).toBeNull(); // só vale uma vez
    const velho = iniciarAutorizacao(sis, 'entrar', 'http://x/api/google/retorno', agora).estado;
    expect(consumirEstado(sis, velho, agora + 11 * MIN)).toBeNull(); // vence em 10 min
  });

  it('confere quem emitiu, para quem e a validade do id_token', () => {
    const token = (c: Record<string, unknown>) => `x.${Buffer.from(JSON.stringify(c)).toString('base64url')}.y`;
    const exp = Math.floor(agora / 1000) + 3600;
    expect(lerIdToken(token({ iss: 'https://accounts.google.com', aud: ambiente.googleClientId, exp, email: 'Ela@Exemplo.com', email_verified: true }), agora))
      .toEqual({ email: 'ela@exemplo.com', emailVerificado: true });
    expect(() => lerIdToken(token({ iss: 'https://outro.com', aud: ambiente.googleClientId, exp, email: 'a@b.c' }), agora)).toThrow();
    expect(() => lerIdToken(token({ iss: 'accounts.google.com', aud: 'outro-app', exp, email: 'a@b.c' }), agora)).toThrow();
    expect(() => lerIdToken(token({ iss: 'accounts.google.com', aud: ambiente.googleClientId, exp: exp - 7200, email: 'a@b.c' }), agora)).toThrow();
  });
});
