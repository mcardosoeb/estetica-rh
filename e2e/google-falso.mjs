/**
 * Google de mentira por HTTP, para os testes de interface: login (OAuth com PKCE), token,
 * lista de agendas e eventos (com ETag, 409, 412, syncToken e mover). Nada sai da máquina.
 * Rotas /_controle/* deixam o teste agir "como ela" direto no Google e ver o que o app fez.
 */
import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';

const PORTA = Number(process.env.PORTA_GOOGLE || 3299);
const CLIENTE = process.env.GOOGLE_CLIENT_ID || 'cliente-e2e';

let s;
function zerar() {
  s = {
    conta: 'ela@teste.com',
    codigos: new Map(),
    agendas: new Map([['clinica@teste', new Map()], ['pessoal@teste', new Map()]]),
    nomes: { 'clinica@teste': 'Clínica', 'pessoal@teste': 'Pessoal' },
    seq: 100,
    pedidos: [],
    revogados: 0,
  };
}
zerar();

const copia = x => JSON.parse(JSON.stringify(x));
const b64 = b => Buffer.from(b).toString('base64url');

function guardar(agenda, ev) {
  s.seq++;
  const salvo = { ...copia(ev), etag: `"${s.seq}"`, updated: new Date().toISOString() };
  s.agendas.get(agenda).set(salvo.id, { ev: salvo, seq: s.seq });
  return copia(salvo);
}

function erro(res, status, mensagem, motivo = 'erro') {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { code: status, message: mensagem, errors: [{ reason: motivo }] } }));
}

function json(res, dados, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(dados));
}

async function corpo(req) {
  let t = '';
  for await (const c of req) t += c;
  return t;
}

function dentro(ev, de, ate) {
  const ini = ev.start?.dateTime ? Date.parse(ev.start.dateTime) : Date.parse(`${ev.start?.date}T00:00:00-03:00`);
  const fim = ev.end?.dateTime ? Date.parse(ev.end.dateTime) : Date.parse(`${ev.end?.date}T00:00:00-03:00`);
  return !(de && fim <= Date.parse(de)) && !(ate && ini >= Date.parse(ate));
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORTA}`);
  const p = url.pathname;
  try {
    if (p === '/saude') return json(res, { ok: true });

    /* ---------------- controle do teste */
    if (p.startsWith('/_controle/')) {
      const d = req.method === 'POST' ? JSON.parse((await corpo(req)) || '{}') : {};
      if (p === '/_controle/zerar') { zerar(); return json(res, { ok: true }); }
      if (p === '/_controle/conta') { s.conta = d.email; return json(res, { ok: true }); }
      if (p === '/_controle/estado') {
        const eventos = {};
        for (const [id, a] of s.agendas) eventos[id] = [...a.values()].map(g => g.ev);
        return json(res, { eventos, pedidos: s.pedidos, revogados: s.revogados });
      }
      if (p === '/_controle/evento') return json(res, guardar(d.agenda, { status: 'confirmed', id: d.ev.id ?? randomBytes(10).toString('hex'), ...d.ev }));
      if (p === '/_controle/alterar') {
        const g = s.agendas.get(d.agenda).get(d.id);
        return json(res, guardar(d.agenda, { ...g.ev, ...d.mudancas }));
      }
      return erro(res, 404, 'controle desconhecido');
    }

    /* ---------------- OAuth */
    if (p === '/o/oauth2/v2/auth') {
      const q = url.searchParams;
      if (q.get('client_id') !== CLIENTE || q.get('code_challenge_method') !== 'S256' || !q.get('code_challenge')) return erro(res, 400, 'pedido inválido');
      const codigo = b64(randomBytes(16));
      s.codigos.set(codigo, { email: s.conta, escopo: q.get('scope'), desafio: q.get('code_challenge'), retorno: q.get('redirect_uri') });
      const volta = new URL(q.get('redirect_uri'));
      volta.searchParams.set('code', codigo);
      volta.searchParams.set('state', q.get('state'));
      res.writeHead(302, { location: volta.toString() });
      return res.end();
    }
    if (p === '/token' && req.method === 'POST') {
      const f = new URLSearchParams(await corpo(req));
      if (f.get('client_id') !== CLIENTE || !f.get('client_secret')) return erro(res, 401, 'invalid_client');
      if (f.get('grant_type') === 'refresh_token') {
        if (!String(f.get('refresh_token')).startsWith('rt-')) return json(res, { error: 'invalid_grant' }, 400);
        return json(res, { access_token: `at-${b64(randomBytes(8))}`, expires_in: 3600 });
      }
      const c = s.codigos.get(f.get('code'));
      s.codigos.delete(f.get('code'));
      const verificador = f.get('code_verifier') ?? '';
      if (!c || c.retorno !== f.get('redirect_uri') || b64(createHash('sha256').update(verificador).digest()) !== c.desafio) return json(res, { error: 'invalid_grant' }, 400);
      const agora = Math.floor(Date.now() / 1000);
      const idToken = [b64('{"alg":"none"}'), b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENTE, exp: agora + 3600, email: c.email, email_verified: true })), 'x'].join('.');
      const agenda = c.escopo.includes('calendar');
      return json(res, {
        access_token: `at-${b64(randomBytes(8))}`, expires_in: 3600, id_token: idToken, scope: c.escopo,
        ...(agenda ? { refresh_token: `rt-${b64(randomBytes(8))}` } : {}),
      });
    }
    if (p === '/revoke' && req.method === 'POST') { s.revogados++; return json(res, {}); }

    /* ---------------- Calendar API */
    if (!p.startsWith('/calendar/v3/')) return erro(res, 404, 'Not Found');
    if (!String(req.headers.authorization ?? '').startsWith('Bearer at-')) return erro(res, 401, 'Invalid Credentials', 'authError');
    const texto = req.method === 'POST' || req.method === 'PATCH' ? await corpo(req) : '';
    const dados = texto ? JSON.parse(texto) : undefined;
    s.pedidos.push({ metodo: req.method, caminho: p, consulta: Object.fromEntries(url.searchParams), corpo: dados, ifMatch: req.headers['if-match'] ?? null });

    if (p === '/calendar/v3/users/me/calendarList') {
      return json(res, { items: [...s.agendas.keys()].map((id, i) => ({ id, summary: s.nomes[id], primary: i === 0, accessRole: 'owner' })) });
    }
    const m = p.match(/^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?(\/move)?$/);
    if (!m) return erro(res, 404, 'Not Found');
    const agendaId = decodeURIComponent(m[1]);
    const a = s.agendas.get(agendaId);
    if (!a) return erro(res, 404, 'Not Found', 'notFound');
    const id = m[2] ? decodeURIComponent(m[2]) : null;
    const q = url.searchParams;

    if (!id && req.method === 'GET') {
      let desde = 0;
      const token = q.get('syncToken');
      if (token) {
        if (!token.startsWith('tok-')) return erro(res, 410, 'Sync token is no longer valid', 'fullSyncRequired');
        desde = Number(token.slice(4));
      }
      let itens = [...a.values()].filter(g => g.seq > desde).sort((x, y) => x.seq - y.seq).map(g => copia(g.ev));
      if (!token) itens = itens.filter(ev => dentro(ev, q.get('timeMin'), q.get('timeMax')));
      return json(res, { items: itens, nextSyncToken: `tok-${s.seq}` });
    }
    if (!id && req.method === 'POST') {
      const novo = dados.id ?? randomBytes(10).toString('hex');
      if (a.has(novo)) return erro(res, 409, 'The requested identifier already exists.', 'duplicate');
      if (dados.attendees?.length) return erro(res, 400, 'o app nunca deve convidar ninguém');
      return json(res, guardar(agendaId, { status: 'confirmed', ...dados, id: novo }));
    }
    const g = id ? a.get(id) : null;
    if (m[3] && req.method === 'POST') {
      const destino = q.get('destination');
      if (!g || g.ev.status === 'cancelled') return erro(res, 404, 'Not Found', 'notFound');
      guardar(agendaId, { ...g.ev, status: 'cancelled' });
      return json(res, guardar(destino, { ...g.ev }));
    }
    if (!g) return erro(res, 404, 'Not Found', 'notFound');
    if (req.method === 'GET') return json(res, g.ev);
    if (req.method === 'PATCH') {
      const se = req.headers['if-match'];
      if (se && se !== g.ev.etag) return erro(res, 412, 'Precondition Failed', 'conditionNotMet');
      const privado = { ...(g.ev.extendedProperties?.private ?? {}), ...(dados.extendedProperties?.private ?? {}) };
      return json(res, guardar(agendaId, { ...g.ev, ...dados, id, extendedProperties: { private: privado } }));
    }
    if (req.method === 'DELETE') {
      if (g.ev.status === 'cancelled') return erro(res, 410, 'Resource has been deleted', 'deleted');
      guardar(agendaId, { ...g.ev, status: 'cancelled' });
      res.writeHead(204);
      return res.end();
    }
    return erro(res, 405, 'Method Not Allowed');
  } catch (e) {
    console.error(e);
    return erro(res, 500, 'erro no Google de mentira');
  }
});

servidor.listen(PORTA, () => console.log(`Google de mentira em http://localhost:${PORTA}`));
