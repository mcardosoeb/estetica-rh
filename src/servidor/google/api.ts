/**
 * Conversa com a API do Google Agenda (só fetch, sem bibliotecas).
 * A sincronização usa a interface ClienteGoogle; nos testes entra um Google falso em memória.
 */
import { ambiente } from '../ambiente';

export interface HorarioGoogle {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

export interface EventoGoogle {
  id: string;
  status?: 'confirmed' | 'tentative' | 'cancelled';
  etag?: string;
  summary?: string;
  description?: string;
  start?: HorarioGoogle;
  end?: HorarioGoogle;
  transparency?: 'opaque' | 'transparent';
  recurringEventId?: string;
  updated?: string;
  /** default, outOfOffice, focusTime, workingLocation, birthday, fromGmail */
  eventType?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string>; shared?: Record<string, string> };
}

export interface AgendaGoogle {
  id: string;
  nome: string;
  principal: boolean;
  dona: boolean;
}

export interface PaginaEventos {
  itens: EventoGoogle[];
  proximaPagina?: string;
  proximoSyncToken?: string;
}

export interface ConsultaEventos {
  syncToken?: string;
  timeMin?: string;
  timeMax?: string;
  pageToken?: string;
}

export interface ClienteGoogle {
  listarAgendas(): Promise<AgendaGoogle[]>;
  listarEventos(agenda: string, consulta: ConsultaEventos): Promise<PaginaEventos>;
  obterEvento(agenda: string, id: string): Promise<EventoGoogle>;
  inserirEvento(agenda: string, evento: EventoGoogle): Promise<EventoGoogle>;
  alterarEvento(agenda: string, id: string, mudancas: Partial<EventoGoogle>, etag?: string | null): Promise<EventoGoogle>;
  apagarEvento(agenda: string, id: string): Promise<void>;
  /** Leva um evento (o mesmo id) de uma agenda para outra. */
  moverEvento(origem: string, id: string, destino: string): Promise<EventoGoogle>;
}

/** Erro da API com o código HTTP (409 já existe, 410 sumiu ou syncToken vencido, 412 mudou no Google). */
export class ErroGoogle extends Error {
  constructor(public status: number, mensagem: string, public motivo: string | null = null) {
    super(mensagem);
  }
  /** Vale tentar de novo mais tarde (rede, limite de uso, falha do Google). */
  get temporario(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500 || (this.status === 403 && /rateLimit|quota/i.test(this.motivo ?? ''));
  }
}

/** Sem autorização válida: ela precisa conectar de novo. */
export class ErroReconectar extends Error {}

type ObterToken = (forcarNovo?: boolean) => Promise<string>;

/** Cliente de verdade, com um token de acesso renovado quando preciso. */
export function clienteHttp(obterToken: ObterToken): ClienteGoogle {
  const base = `${ambiente.googleApi}/calendar/v3`;

  async function pedir<T>(metodo: string, caminho: string, opcoes: { consulta?: Record<string, string | undefined>; corpo?: unknown; etag?: string | null } = {}): Promise<T> {
    const url = new URL(base + caminho);
    for (const [k, v] of Object.entries(opcoes.consulta ?? {})) if (v !== undefined) url.searchParams.set(k, v);
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const token = await obterToken(tentativa > 0);
      let r: Response;
      try {
        r = await fetch(url, {
          method: metodo,
          headers: {
            authorization: `Bearer ${token}`,
            ...(opcoes.corpo !== undefined ? { 'content-type': 'application/json' } : {}),
            ...(opcoes.etag ? { 'if-match': opcoes.etag } : {}),
          },
          body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
          signal: AbortSignal.timeout(20000),
        });
      } catch {
        throw new ErroGoogle(0, 'Sem conexão com o Google.');
      }
      if (r.status === 401 && tentativa === 0) continue; // token vencido: renova e tenta uma vez
      if (r.status === 401) throw new ErroReconectar('A autorização do Google não vale mais.');
      if (r.status === 204) return undefined as T;
      const dados = await r.json().catch(() => null);
      if (!r.ok) {
        const erro = dados?.error as { message?: string; errors?: { reason?: string }[] } | undefined;
        throw new ErroGoogle(r.status, erro?.message ?? `Google respondeu ${r.status}`, erro?.errors?.[0]?.reason ?? null);
      }
      return dados as T;
    }
    throw new ErroReconectar('A autorização do Google não vale mais.');
  }

  const agendaUrl = (agenda: string) => `/calendars/${encodeURIComponent(agenda)}`;

  return {
    async listarAgendas() {
      const agendas: AgendaGoogle[] = [];
      let pagina: string | undefined;
      do {
        const r = await pedir<{ items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean; accessRole?: string }[]; nextPageToken?: string }>(
          'GET', '/users/me/calendarList', { consulta: { maxResults: '250', pageToken: pagina, minAccessRole: 'writer' } });
        for (const a of r.items ?? []) {
          agendas.push({ id: a.id, nome: a.summaryOverride || a.summary || a.id, principal: !!a.primary, dona: a.accessRole === 'owner' });
        }
        pagina = r.nextPageToken;
      } while (pagina);
      return agendas;
    },

    async listarEventos(agenda, c) {
      const r = await pedir<{ items?: EventoGoogle[]; nextPageToken?: string; nextSyncToken?: string }>('GET', `${agendaUrl(agenda)}/events`, {
        consulta: {
          singleEvents: 'true',
          showDeleted: 'true',
          maxResults: '2500',
          syncToken: c.syncToken,
          timeMin: c.syncToken ? undefined : c.timeMin,
          timeMax: c.syncToken ? undefined : c.timeMax,
          pageToken: c.pageToken,
        },
      });
      return { itens: r.items ?? [], proximaPagina: r.nextPageToken, proximoSyncToken: r.nextSyncToken };
    },

    obterEvento(agenda, id) {
      return pedir<EventoGoogle>('GET', `${agendaUrl(agenda)}/events/${encodeURIComponent(id)}`);
    },

    inserirEvento(agenda, evento) {
      return pedir<EventoGoogle>('POST', `${agendaUrl(agenda)}/events`, { consulta: { sendUpdates: 'none' }, corpo: evento });
    },

    alterarEvento(agenda, id, mudancas, etag) {
      return pedir<EventoGoogle>('PATCH', `${agendaUrl(agenda)}/events/${encodeURIComponent(id)}`, { consulta: { sendUpdates: 'none' }, corpo: mudancas, etag });
    },

    async apagarEvento(agenda, id) {
      await pedir<void>('DELETE', `${agendaUrl(agenda)}/events/${encodeURIComponent(id)}`, { consulta: { sendUpdates: 'none' } });
    },

    moverEvento(origem, id, destino) {
      return pedir<EventoGoogle>('POST', `${agendaUrl(origem)}/events/${encodeURIComponent(id)}/move`, { consulta: { destination: destino, sendUpdates: 'none' } });
    },
  };
}
