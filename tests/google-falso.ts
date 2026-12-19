/**
 * Um Google Agenda de mentira, em memória, que se comporta como o de verdade nos pontos que importam:
 * ids únicos por agenda (409), ETag com If-Match (412), eventos apagados que continuam existindo
 * como "cancelled", syncToken (410 quando vence), paginação e mover entre agendas.
 * Também dá para "agir como ela" direto no Google (criar, mudar, apagar) e programar falhas.
 */
import { randomBytes } from 'node:crypto';
import {
  ErroGoogle, type AgendaGoogle, type ClienteGoogle, type ConsultaEventos, type EventoGoogle, type PaginaEventos,
} from '@/servidor/google/api';

interface Guardado {
  ev: EventoGoogle;
  seq: number;
}

type Metodo = 'listar' | 'obter' | 'inserir' | 'alterar' | 'apagar' | 'mover';

export interface Falha {
  metodo?: Metodo;
  status: number;
  /** A gravação acontece, mas a resposta se perde no caminho. */
  depoisDeGravar?: boolean;
}

const copia = <T,>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

function dentroDaJanela(ev: EventoGoogle, de?: string, ate?: string): boolean {
  const ini = ev.start?.dateTime ? Date.parse(ev.start.dateTime) : ev.start?.date ? Date.parse(`${ev.start.date}T00:00:00-03:00`) : NaN;
  const fim = ev.end?.dateTime ? Date.parse(ev.end.dateTime) : ev.end?.date ? Date.parse(`${ev.end.date}T00:00:00-03:00`) : ini;
  if (de && fim <= Date.parse(de)) return false;
  if (ate && ini >= Date.parse(ate)) return false;
  return true;
}

export class GoogleFalso implements ClienteGoogle {
  agendas = new Map<string, Map<string, Guardado>>();
  seq = 100;
  chamadas: { metodo: Metodo; agenda: string; id?: string; corpo?: unknown; etag?: string | null }[] = [];
  falhas: Falha[] = [];
  /** O próximo pedido com syncToken recebe 410 (token vencido). */
  vencerToken = false;
  tamanhoPagina = 2500;
  /** Roda no meio de uma chamada (para simular ela mexendo no app enquanto o envio está no ar). */
  durante: ((metodo: Metodo) => void) | null = null;

  constructor(...ids: string[]) {
    for (const id of ids) this.agendas.set(id, new Map());
  }

  private agenda(id: string): Map<string, Guardado> {
    const a = this.agendas.get(id);
    if (!a) throw new ErroGoogle(404, 'Not Found');
    return a;
  }

  private guardar(a: Map<string, Guardado>, ev: EventoGoogle): EventoGoogle {
    this.seq++;
    const salvo = { ...copia(ev), etag: `"${this.seq}"`, updated: new Date(1_800_000_000_000 + this.seq * 1000).toISOString() };
    a.set(salvo.id, { ev: salvo, seq: this.seq });
    return copia(salvo);
  }

  private entrar(metodo: Metodo, agenda: string, id?: string, corpo?: unknown, etag?: string | null): Falha | null {
    this.chamadas.push({ metodo, agenda, id, corpo: copia(corpo), etag });
    const i = this.falhas.findIndex(f => !f.metodo || f.metodo === metodo);
    const falha = i >= 0 ? this.falhas.splice(i, 1)[0] : null;
    if (falha && !falha.depoisDeGravar) throw new ErroGoogle(falha.status, 'falha programada');
    const d = this.durante;
    if (d) {
      this.durante = null;
      d(metodo);
    }
    return falha;
  }

  private sair(falha: Falha | null): void {
    if (falha) throw new ErroGoogle(falha.status, 'resposta perdida');
  }

  contar(metodo: Metodo): number {
    return this.chamadas.filter(c => c.metodo === metodo).length;
  }

  /* ------------------------------------------------ ela mexendo direto no Google */

  criarDireto(agenda: string, ev: Partial<EventoGoogle>): EventoGoogle {
    const id = ev.id ?? randomBytes(10).toString('hex');
    return this.guardar(this.agenda(agenda), { status: 'confirmed', ...copia(ev), id } as EventoGoogle);
  }

  alterarDireto(agenda: string, id: string, mudancas: Partial<EventoGoogle>): EventoGoogle {
    const a = this.agenda(agenda);
    const g = a.get(id);
    if (!g) throw new Error(`evento ${id} não existe`);
    return this.guardar(a, { ...g.ev, ...copia(mudancas), id });
  }

  apagarDireto(agenda: string, id: string): void {
    this.alterarDireto(agenda, id, { status: 'cancelled' });
  }

  /** Some de vez (o Google não guarda mais nem como apagado). */
  sumirDireto(agenda: string, id: string): void {
    this.agenda(agenda).delete(id);
  }

  ver(agenda: string, id: string): EventoGoogle | undefined {
    return copia(this.agendas.get(agenda)?.get(id)?.ev);
  }

  ativos(agenda: string): EventoGoogle[] {
    return [...this.agenda(agenda).values()].filter(g => g.ev.status !== 'cancelled').map(g => copia(g.ev));
  }

  /* ------------------------------------------------ API */

  async listarAgendas(): Promise<AgendaGoogle[]> {
    return [...this.agendas.keys()].map((id, i) => ({ id, nome: id, principal: i === 0, dona: true }));
  }

  async listarEventos(agenda: string, c: ConsultaEventos): Promise<PaginaEventos> {
    this.entrar('listar', agenda);
    const a = this.agenda(agenda);
    let desde = 0;
    if (c.syncToken) {
      if (this.vencerToken || !c.syncToken.startsWith('tok-')) {
        this.vencerToken = false;
        throw new ErroGoogle(410, 'Sync token is no longer valid, a full sync is required.');
      }
      desde = Number(c.syncToken.slice(4));
    }
    let itens = [...a.values()].filter(g => g.seq > desde).sort((x, y) => x.seq - y.seq).map(g => copia(g.ev));
    if (!c.syncToken) itens = itens.filter(ev => dentroDaJanela(ev, c.timeMin, c.timeMax));
    const inicio = c.pageToken ? Number(c.pageToken) : 0;
    const fim = inicio + this.tamanhoPagina;
    const ultima = fim >= itens.length;
    return { itens: itens.slice(inicio, fim), proximaPagina: ultima ? undefined : String(fim), proximoSyncToken: ultima ? `tok-${this.seq}` : undefined };
  }

  async obterEvento(agenda: string, id: string): Promise<EventoGoogle> {
    this.entrar('obter', agenda, id);
    const g = this.agenda(agenda).get(id);
    if (!g) throw new ErroGoogle(404, 'Not Found');
    return copia(g.ev);
  }

  async inserirEvento(agenda: string, ev: EventoGoogle): Promise<EventoGoogle> {
    const falha = this.entrar('inserir', agenda, ev.id, ev);
    const a = this.agenda(agenda);
    const id = ev.id ?? randomBytes(10).toString('hex');
    if (!/^[a-v0-9]{5,1024}$/.test(id)) throw new ErroGoogle(400, 'Invalid resource id value.');
    if (a.has(id)) throw new ErroGoogle(409, 'The requested identifier already exists.');
    if ((ev as { attendees?: unknown[] }).attendees?.length) throw new Error('o app nunca pode convidar ninguém');
    const salvo = this.guardar(a, { status: 'confirmed', ...copia(ev), id });
    this.sair(falha);
    return salvo;
  }

  async alterarEvento(agenda: string, id: string, mudancas: Partial<EventoGoogle>, etag?: string | null): Promise<EventoGoogle> {
    const falha = this.entrar('alterar', agenda, id, mudancas, etag);
    const a = this.agenda(agenda);
    const g = a.get(id);
    if (!g) throw new ErroGoogle(404, 'Not Found');
    if (etag && g.ev.etag !== etag) throw new ErroGoogle(412, 'Precondition Failed');
    if ((mudancas as { attendees?: unknown[] }).attendees?.length) throw new Error('o app nunca pode convidar ninguém');
    const privado = { ...(g.ev.extendedProperties?.private ?? {}), ...(mudancas.extendedProperties?.private ?? {}) };
    const salvo = this.guardar(a, { ...g.ev, ...copia(mudancas), id, extendedProperties: { ...g.ev.extendedProperties, private: privado } });
    this.sair(falha);
    return salvo;
  }

  async apagarEvento(agenda: string, id: string): Promise<void> {
    const falha = this.entrar('apagar', agenda, id);
    const a = this.agenda(agenda);
    const g = a.get(id);
    if (!g) throw new ErroGoogle(404, 'Not Found');
    if (g.ev.status === 'cancelled') throw new ErroGoogle(410, 'Resource has been deleted');
    this.guardar(a, { ...g.ev, status: 'cancelled' });
    this.sair(falha);
  }

  async moverEvento(origem: string, id: string, destino: string): Promise<EventoGoogle> {
    const falha = this.entrar('mover', origem, id, { destino });
    const a = this.agenda(origem);
    const b = this.agenda(destino);
    const g = a.get(id);
    if (!g || g.ev.status === 'cancelled') throw new ErroGoogle(404, 'Not Found');
    this.guardar(a, { ...g.ev, status: 'cancelled' });
    const salvo = this.guardar(b, { ...g.ev });
    this.sair(falha);
    return salvo;
  }
}
