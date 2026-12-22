/**
 * Evolução da cliente no banco: ficha de saúde, fotos, registro das sessões, planos, notas da pele, termos,
 * a pergunta "mudou algo?" de cada atendimento e o convite para a própria cliente preencher a ficha.
 * Fotos e assinaturas ficam no próprio banco (entram na cópia de segurança junto com o resto).
 */
import { createHash } from 'node:crypto';
import { APP } from '@/lib/config';
import {
  alertasDaFicha, AREA_POR_CHAVE, CUIDADOS_PADRAO, DIAS_PERGUNTA_POS, fichaVencida, MODELOS_TERMO, PERGUNTA_POR_CHAVE,
  situacaoPlano, textoTermo, type Categoria, type Ficha, type ModeloTermo, type NotasPele, type Parametros, type Respostas,
} from '@/lib/evolucao';
import { isoDe, msDe, paraLocal, somarDias, deLocal, type DataLocal } from '@/lib/tempo';
import { primeiroNome, rotuloProcedimentos } from '@/lib/texto';
import type {
  AvaliacaoDTO, CategoriasAtendimentoDTO, EvolucaoDTO, FichaDTO, FotoDTO, PerguntaPosDTO, PlanoDTO, RegistroDTO, TermoDTO,
} from '@/lib/tipos';
import { ErroAgenda } from './acoes';
import type { Banco } from './banco';
import { novoId, tokenAleatorio } from './ids';

const dataDe = (iso: string) => paraLocal(msDe(iso)).data;
const json = <T,>(s: string | null, padrao: T): T => { if (!s) return padrao; try { return JSON.parse(s) as T; } catch { return padrao; } };

function exigirCliente(db: Banco, id: string): { id: string; nome: string; telefone: string | null } {
  const c = db.prepare('SELECT id, nome, telefone FROM clientes WHERE id = ?').get(id) as { id: string; nome: string; telefone: string | null } | undefined;
  if (!c) throw new ErroAgenda('nao_encontrado', 'Essa cliente não existe mais.', 404);
  return c;
}

function exigirAtendimento(db: Banco, id: string): { id: string; cliente_id: string; inicio: string; status: string } {
  const a = db.prepare('SELECT id, cliente_id, inicio, status FROM atendimentos WHERE id = ?').get(id) as { id: string; cliente_id: string; inicio: string; status: string } | undefined;
  if (!a) throw new ErroAgenda('nao_encontrado', 'Esse atendimento não existe mais.', 404);
  return a;
}

/* ------------------------------------------------------------------ ficha */

interface FichaLinha { respostas: string; fototipo: number | null; tipo_pele: string | null; pelo_cor: string | null; pelo_espessura: string | null; origem: 'app' | 'cliente'; conferida: number; atualizado_em: string }

export function lerFicha(db: Banco, clienteId: string, agoraMs: number): FichaDTO | null {
  const l = db.prepare('SELECT * FROM fichas WHERE cliente_id = ?').get(clienteId) as FichaLinha | undefined;
  if (!l) return null;
  const atualizada = dataDe(l.atualizado_em);
  return {
    respostas: json<Respostas>(l.respostas, {}),
    fototipo: l.fototipo, tipoPele: l.tipo_pele, peloCor: l.pelo_cor, peloEspessura: l.pelo_espessura,
    origem: l.origem, conferida: !!l.conferida, atualizadaEm: atualizada, vencida: fichaVencida(atualizada, paraLocal(agoraMs).data),
  };
}

/** Só guarda as perguntas conhecidas; detalhe só quando a resposta é sim. */
export function limparRespostas(r: Respostas): Respostas {
  const limpo: Respostas = {};
  for (const [k, v] of Object.entries(r)) {
    const p = PERGUNTA_POR_CHAVE.get(k);
    if (!p || typeof v?.sim !== 'boolean') continue;
    limpo[k] = v.sim && p.detalhe && v.detalhe?.trim() ? { sim: true, detalhe: v.detalhe.trim().slice(0, 200) } : { sim: v.sim };
  }
  return limpo;
}

export function salvarFicha(db: Banco, clienteId: string, f: Ficha, origem: 'app' | 'cliente', agoraMs: number): void {
  exigirCliente(db, clienteId);
  db.prepare(`INSERT INTO fichas (cliente_id, respostas, fototipo, tipo_pele, pelo_cor, pelo_espessura, origem, conferida, atualizado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(cliente_id) DO UPDATE SET respostas = excluded.respostas, fototipo = excluded.fototipo, tipo_pele = excluded.tipo_pele,
      pelo_cor = excluded.pelo_cor, pelo_espessura = excluded.pelo_espessura, origem = excluded.origem, conferida = excluded.conferida,
      atualizado_em = excluded.atualizado_em`)
    .run(clienteId, JSON.stringify(limparRespostas(f.respostas)), f.fototipo, f.tipoPele, f.peloCor, f.peloEspessura, origem, origem === 'app' ? 1 : 0, isoDe(agoraMs));
}

export function conferirFicha(db: Banco, clienteId: string): void {
  db.prepare('UPDATE fichas SET conferida = 1 WHERE cliente_id = ?').run(clienteId);
}

/* ------------------------------------------------------------------ categorias de um atendimento */

export function categoriasDoAtendimento(db: Banco, atendimentoId: string): CategoriasAtendimentoDTO {
  const procs = db.prepare(`SELECT p.nome, p.categoria, p.cuidados FROM atendimento_procedimentos ap JOIN procedimentos p ON p.id = ap.procedimento_id
    WHERE ap.atendimento_id = ? ORDER BY ap.ordem`).all(atendimentoId) as { nome: string; categoria: Categoria | null; cuidados: string | null }[];
  const categorias = [...new Set(procs.map(p => p.categoria ?? 'outro'))];
  const cuidados = procs.map(p => p.cuidados?.trim() || CUIDADOS_PADRAO[p.categoria ?? 'outro']);
  return { categorias, nomes: procs.map(p => p.nome), cuidados: [...new Set(cuidados)].join('\n\n') };
}

export function categoriasDosProcedimentos(db: Banco, ids: string[]): Categoria[] {
  if (!ids.length) return [];
  const linhas = db.prepare(`SELECT categoria FROM procedimentos WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as { categoria: Categoria | null }[];
  return [...new Set(linhas.map(l => l.categoria ?? 'outro'))];
}

/* ------------------------------------------------------------------ "mudou algo desde a última vez?" */

export function gravarChecagem(db: Banco, atendimentoId: string, mudou: boolean, texto: string | null, agoraMs: number): void {
  exigirAtendimento(db, atendimentoId);
  db.prepare('UPDATE atendimentos SET checagem = ? WHERE id = ?')
    .run(JSON.stringify({ mudou, texto: mudou ? (texto?.trim().slice(0, 300) || null) : null, em: isoDe(agoraMs) }), atendimentoId);
}

export function lerChecagem(db: Banco, atendimentoId: string): { mudou: boolean; texto: string | null; em: string } | null {
  const l = db.prepare('SELECT checagem FROM atendimentos WHERE id = ?').get(atendimentoId) as { checagem: string | null } | undefined;
  return json(l?.checagem ?? null, null);
}

/* ------------------------------------------------------------------ fotos */

const JPEG = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export function salvarFoto(db: Banco, f: { clienteId: string; atendimentoId: string | null; area: string; imagem: Buffer; miniatura: Buffer; largura: number; altura: number }, agoraMs: number): string {
  exigirCliente(db, f.clienteId);
  if (!AREA_POR_CHAVE.has(f.area)) throw new ErroAgenda('entrada', 'Escolha a área da foto.');
  if (!JPEG(f.imagem) || !JPEG(f.miniatura)) throw new ErroAgenda('entrada', 'Formato de foto inválido.');
  let data = paraLocal(agoraMs).data;
  if (f.atendimentoId) {
    const a = exigirAtendimento(db, f.atendimentoId);
    if (a.cliente_id !== f.clienteId) throw new ErroAgenda('entrada', 'Esse atendimento é de outra cliente.');
    data = dataDe(a.inicio);
  }
  const id = novoId();
  db.prepare('INSERT INTO fotos (id, cliente_id, atendimento_id, area, data, tirada_em, largura, altura, imagem, miniatura) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, f.clienteId, f.atendimentoId, f.area, data, isoDe(agoraMs), Math.round(f.largura), Math.round(f.altura), f.imagem, f.miniatura);
  return id;
}

export function lerImagem(db: Banco, id: string, tamanho: 'mini' | 'grande'): Buffer | null {
  const l = db.prepare(`SELECT ${tamanho === 'mini' ? 'miniatura' : 'imagem'} AS b FROM fotos WHERE id = ?`).get(id) as { b: Buffer } | undefined;
  return l?.b ?? null;
}

export function apagarFoto(db: Banco, id: string): void {
  const r = db.prepare('DELETE FROM fotos WHERE id = ?').run(id);
  if (!r.changes) throw new ErroAgenda('nao_encontrado', 'Essa foto já foi apagada.', 404);
}

export function mudarAreaFoto(db: Banco, id: string, area: string): void {
  if (!AREA_POR_CHAVE.has(area)) throw new ErroAgenda('entrada', 'Escolha a área da foto.');
  db.prepare('UPDATE fotos SET area = ? WHERE id = ?').run(area, id);
}

/* ------------------------------------------------------------------ registro da sessão */

export interface EntradaRegistro { atendimentoId: string; area: string; parametros: Parametros | null; reacoes: string[]; dor: number | null; reducao: number | null; nota: string | null }

export function salvarRegistros(db: Banco, atendimentoId: string, itens: Omit<EntradaRegistro, 'atendimentoId'>[], agoraMs: number): void {
  const a = exigirAtendimento(db, atendimentoId);
  if (a.status === 'cancelado') throw new ErroAgenda('entrada', 'Esse atendimento foi cancelado.');
  const areas = new Set<string>();
  for (const i of itens) {
    if (!AREA_POR_CHAVE.has(i.area)) throw new ErroAgenda('entrada', 'Escolha a área tratada.');
    if (areas.has(i.area)) throw new ErroAgenda('entrada', 'Área repetida.');
    areas.add(i.area);
  }
  db.transaction(() => {
    db.prepare('DELETE FROM registros WHERE atendimento_id = ?').run(atendimentoId);
    const ins = db.prepare(`INSERT INTO registros (id, atendimento_id, cliente_id, area, parametros, reacoes, dor, reducao, nota, criado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const i of itens) {
      const p = i.parametros && Object.values(i.parametros).some(v => v != null && v !== '') ? JSON.stringify(i.parametros) : null;
      const reacoes = i.reacoes.filter(r => r !== 'nenhuma');
      ins.run(novoId(), atendimentoId, a.cliente_id, i.area, p, JSON.stringify(reacoes), i.dor, i.reducao, i.nota?.trim() || null, isoDe(agoraMs));
    }
  })();
}

interface RegistroLinha { id: string; atendimento_id: string; area: string; parametros: string | null; reacoes: string | null; dor: number | null; reducao: number | null; nota: string | null; inicio: string; status: string; procs: string | null }

const SELECT_REG = `SELECT r.*, a.inicio, a.status,
  (SELECT json_group_array(p.nome) FROM atendimento_procedimentos ap JOIN procedimentos p ON p.id = ap.procedimento_id WHERE ap.atendimento_id = a.id) AS procs
  FROM registros r JOIN atendimentos a ON a.id = r.atendimento_id`;

function registroDTO(l: RegistroLinha): RegistroDTO {
  return {
    id: l.id, atendimentoId: l.atendimento_id, data: dataDe(l.inicio), area: l.area,
    procedimento: rotuloProcedimentos(json<string[]>(l.procs, [])),
    parametros: json<Parametros | null>(l.parametros, null), reacoes: json<string[]>(l.reacoes, []),
    dor: l.dor, reducao: l.reducao, nota: l.nota,
  };
}

export function registrosDoAtendimento(db: Banco, atendimentoId: string): RegistroDTO[] {
  return (db.prepare(`${SELECT_REG} WHERE r.atendimento_id = ? ORDER BY r.rowid`).all(atendimentoId) as RegistroLinha[]).map(registroDTO);
}

/** Último registro de cada área (para "Repetir parâmetros da última vez"), antes deste atendimento. */
export function ultimosPorArea(db: Banco, clienteId: string, antesDeIso: string): Record<string, RegistroDTO> {
  const linhas = db.prepare(`${SELECT_REG} WHERE r.cliente_id = ? AND a.inicio < ? AND a.status != 'cancelado' ORDER BY a.inicio DESC`).all(clienteId, antesDeIso) as RegistroLinha[];
  const res: Record<string, RegistroDTO> = {};
  for (const l of linhas) if (!res[l.area]) res[l.area] = registroDTO(l);
  return res;
}

/* ------------------------------------------------------------------ planos */

export function salvarPlano(db: Banco, p: { id?: string; clienteId: string; area: string; categoria: Categoria; total: number; intervaloDias: number; feitasAntes: number; meta: string | null; ativo?: boolean }, agoraMs: number): string {
  exigirCliente(db, p.clienteId);
  if (!AREA_POR_CHAVE.has(p.area)) throw new ErroAgenda('entrada', 'Escolha a área.');
  if (p.id) {
    const r = db.prepare('UPDATE planos SET area = ?, categoria = ?, total = ?, intervalo = ?, feitas_antes = ?, meta = ?, ativo = ? WHERE id = ? AND cliente_id = ?')
      .run(p.area, p.categoria, p.total, p.intervaloDias, p.feitasAntes, p.meta?.trim() || null, p.ativo === false ? 0 : 1, p.id, p.clienteId);
    if (!r.changes) throw new ErroAgenda('nao_encontrado', 'Esse plano não existe mais.', 404);
    return p.id;
  }
  const id = novoId();
  db.prepare('INSERT INTO planos (id, cliente_id, area, categoria, total, intervalo, feitas_antes, meta, ativo, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)')
    .run(id, p.clienteId, p.area, p.categoria, p.total, p.intervaloDias, p.feitasAntes, p.meta?.trim() || null, isoDe(agoraMs));
  return id;
}

export function apagarPlano(db: Banco, id: string): void {
  db.prepare('DELETE FROM planos WHERE id = ?').run(id);
}

/* ------------------------------------------------------------------ notas da pele */

export function salvarAvaliacao(db: Banco, a: { id?: string; clienteId: string; data: DataLocal; notas: NotasPele; nota: string | null }, agoraMs: number): string {
  exigirCliente(db, a.clienteId);
  if (!Object.keys(a.notas).length) throw new ErroAgenda('entrada', 'Dê nota para pelo menos um item.');
  if (a.id) {
    db.prepare('UPDATE avaliacoes SET data = ?, notas = ?, nota = ? WHERE id = ? AND cliente_id = ?').run(a.data, JSON.stringify(a.notas), a.nota?.trim() || null, a.id, a.clienteId);
    return a.id;
  }
  const id = novoId();
  db.prepare('INSERT INTO avaliacoes (id, cliente_id, data, notas, nota, criado_em) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, a.clienteId, a.data, JSON.stringify(a.notas), a.nota?.trim() || null, isoDe(agoraMs));
  return id;
}

export function apagarAvaliacao(db: Banco, id: string): void {
  db.prepare('DELETE FROM avaliacoes WHERE id = ?').run(id);
}

/* ------------------------------------------------------------------ termos */

const PNG = (b: Buffer) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

export function assinarTermo(db: Banco, t: { clienteId: string; modelo: ModeloTermo; assinatura: Buffer }, agoraMs: number): string {
  const c = exigirCliente(db, t.clienteId);
  const m = MODELOS_TERMO.find(x => x.k === t.modelo);
  if (!m) throw new ErroAgenda('entrada', 'Escolha o termo.');
  if (!PNG(t.assinatura) || t.assinatura.length > 80_000) throw new ErroAgenda('entrada', 'Assinatura inválida. Assine de novo.');
  const id = novoId();
  // o texto fica guardado como foi assinado (se o modelo mudar um dia, o assinado não muda)
  db.prepare('INSERT INTO termos (id, cliente_id, modelo, titulo, texto, assinatura, assinado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, c.id, m.k, m.titulo, textoTermo(m.k, c.nome, APP.marca), t.assinatura, isoDe(agoraMs));
  return id;
}

export function revogarTermo(db: Banco, id: string, agoraMs: number): void {
  db.prepare('UPDATE termos SET revogado_em = ? WHERE id = ? AND revogado_em IS NULL').run(isoDe(agoraMs), id);
}

export function lerAssinatura(db: Banco, id: string): Buffer | null {
  const l = db.prepare('SELECT assinatura FROM termos WHERE id = ?').get(id) as { assinatura: Buffer } | undefined;
  return l?.assinatura ?? null;
}

export function lerTermo(db: Banco, id: string): (TermoDTO & { texto: string; cliente: string }) | null {
  const l = db.prepare('SELECT t.*, c.nome AS cliente FROM termos t JOIN clientes c ON c.id = t.cliente_id WHERE t.id = ?').get(id) as
    { id: string; modelo: ModeloTermo; titulo: string; texto: string; assinado_em: string; revogado_em: string | null; cliente: string } | undefined;
  if (!l) return null;
  return { id: l.id, modelo: l.modelo, titulo: l.titulo, assinadoEm: l.assinado_em, revogadoEm: l.revogado_em, texto: l.texto, cliente: l.cliente };
}

/* ------------------------------------------------------------------ convite para a cliente preencher a ficha */

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const DIAS_CONVITE = 14;

export function criarConvite(db: Banco, clienteId: string, agoraMs: number): string {
  exigirCliente(db, clienteId);
  const token = tokenAleatorio(18);
  db.prepare('INSERT INTO convites_ficha (hash, cliente_id, criado_em, expira_em) VALUES (?, ?, ?, ?)')
    .run(hashToken(token), clienteId, isoDe(agoraMs), isoDe(agoraMs + DIAS_CONVITE * 86400000));
  // limpa os vencidos
  db.prepare('DELETE FROM convites_ficha WHERE expira_em < ?').run(isoDe(agoraMs - 30 * 86400000));
  return token;
}

function conviteValido(db: Banco, token: string, agoraMs: number): { cliente_id: string; nome: string } {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw new ErroAgenda('convite', 'Link inválido.', 404);
  const l = db.prepare(`SELECT v.cliente_id, v.expira_em, v.usado_em, c.nome FROM convites_ficha v JOIN clientes c ON c.id = v.cliente_id WHERE v.hash = ?`)
    .get(hashToken(token)) as { cliente_id: string; expira_em: string; usado_em: string | null; nome: string } | undefined;
  if (!l) throw new ErroAgenda('convite', 'Link inválido.', 404);
  if (l.usado_em) throw new ErroAgenda('convite_usado', 'Essa ficha já foi enviada. Obrigada!', 410);
  if (msDe(l.expira_em) < agoraMs) throw new ErroAgenda('convite_vencido', 'Esse link venceu. Peça um novo pelo WhatsApp.', 410);
  return l;
}

/** O que a página pública mostra: só o primeiro nome (nenhum dado de saúde volta para o navegador). */
export function paginaConvite(db: Banco, token: string, agoraMs: number): { nome: string; estetica: string } {
  const c = conviteValido(db, token, agoraMs);
  return { nome: primeiroNome(c.nome), estetica: APP.marca };
}

export function responderConvite(db: Banco, token: string, f: Ficha, agoraMs: number): void {
  db.transaction(() => {
    const c = conviteValido(db, token, agoraMs);
    salvarFicha(db, c.cliente_id, f, 'cliente', agoraMs);
    db.prepare('UPDATE convites_ficha SET usado_em = ? WHERE hash = ?').run(isoDe(agoraMs), hashToken(token));
  })();
}

/** Cliente sem ficha (ou com ficha velha) que acabou de marcar pelo link: ganha o convite. */
export function conviteSeFaltarFicha(db: Banco, clienteId: string, agoraMs: number): string | null {
  const f = db.prepare('SELECT atualizado_em FROM fichas WHERE cliente_id = ?').get(clienteId) as { atualizado_em: string } | undefined;
  // com ficha já existente, o link público não oferece trocar (protege a ficha de quem só sabe o telefone)
  if (f) return null;
  return criarConvite(db, clienteId, agoraMs);
}

/* ------------------------------------------------------------------ "como ficou a pele?" (2 dias depois) */

export function perguntasPos(db: Banco, agoraMs: number): PerguntaPosDTO[] {
  const hoje = paraLocal(agoraMs).data;
  const de = isoDe(deLocal(somarDias(hoje, -DIAS_PERGUNTA_POS - 1), 0));
  const ate = isoDe(deLocal(somarDias(hoje, -DIAS_PERGUNTA_POS + 1), 0));
  const linhas = db.prepare(`SELECT a.id, a.inicio, c.id AS cliente_id, c.nome, c.telefone,
      (SELECT json_group_array(json_object('nome', p.nome, 'categoria', p.categoria)) FROM atendimento_procedimentos ap JOIN procedimentos p ON p.id = ap.procedimento_id WHERE ap.atendimento_id = a.id) AS procs
    FROM atendimentos a JOIN clientes c ON c.id = a.cliente_id
    WHERE a.status = 'finalizado' AND a.pos_perguntado = 0 AND a.inicio >= ? AND a.inicio < ?
    ORDER BY a.inicio`).all(de, ate) as { id: string; inicio: string; cliente_id: string; nome: string; telefone: string | null; procs: string }[];
  const res: PerguntaPosDTO[] = [];
  for (const l of linhas) {
    const procs = json<{ nome: string; categoria: Categoria | null }[]>(l.procs, []);
    if (!procs.some(p => p.categoria === 'led' || p.categoria === 'laser' || p.categoria === 'facial')) continue;
    res.push({ atendimentoId: l.id, clienteId: l.cliente_id, cliente: l.nome, telefone: l.telefone, data: dataDe(l.inicio), procedimento: rotuloProcedimentos(procs.map(p => p.nome)) });
  }
  return res;
}

export function marcarPosPerguntado(db: Banco, atendimentoId: string): void {
  db.prepare('UPDATE atendimentos SET pos_perguntado = 1 WHERE id = ?').run(atendimentoId);
}

/* ------------------------------------------------------------------ tudo de uma cliente */

export function evolucaoDaCliente(db: Banco, clienteId: string, agoraMs: number): EvolucaoDTO {
  const c = exigirCliente(db, clienteId);
  const hoje = paraLocal(agoraMs).data;
  const ficha = lerFicha(db, clienteId, agoraMs);
  const fotos = (db.prepare('SELECT id, atendimento_id, area, data, largura, altura FROM fotos WHERE cliente_id = ? ORDER BY data DESC, tirada_em DESC').all(clienteId) as
    { id: string; atendimento_id: string | null; area: string; data: string; largura: number; altura: number }[])
    .map<FotoDTO>(f => ({ id: f.id, atendimentoId: f.atendimento_id, area: f.area, data: f.data, largura: f.largura, altura: f.altura }));
  const registros = (db.prepare(`${SELECT_REG} WHERE r.cliente_id = ? AND a.status != 'cancelado' ORDER BY a.inicio DESC`).all(clienteId) as RegistroLinha[]).map(registroDTO);
  const porArea = new Map<string, DataLocal[]>();
  for (const r of registros) porArea.set(r.area, [...(porArea.get(r.area) ?? []), r.data]);
  const planos = (db.prepare('SELECT * FROM planos WHERE cliente_id = ? ORDER BY ativo DESC, criado_em DESC').all(clienteId) as
    { id: string; area: string; categoria: Categoria; total: number; intervalo: number; feitas_antes: number; meta: string | null; ativo: number; criado_em: string }[])
    .map<PlanoDTO>(p => {
      const desde = dataDe(p.criado_em);
      const sessoes = (porArea.get(p.area) ?? []).filter(d => d >= desde);
      const fantasmas = Array.from({ length: p.feitas_antes }, () => somarDias(desde, -p.intervalo));
      const s = situacaoPlano({ area: p.area, total: p.total, intervaloDias: p.intervalo }, [...fantasmas, ...sessoes], hoje);
      return { id: p.id, area: p.area, categoria: p.categoria, intervaloDias: p.intervalo, feitasAntes: p.feitas_antes, meta: p.meta, ativo: !!p.ativo, ...s };
    });
  const avaliacoes = (db.prepare('SELECT id, data, notas, nota FROM avaliacoes WHERE cliente_id = ? ORDER BY data DESC, criado_em DESC').all(clienteId) as
    { id: string; data: string; notas: string; nota: string | null }[])
    .map<AvaliacaoDTO>(a => ({ id: a.id, data: a.data, notas: json<NotasPele>(a.notas, {}), nota: a.nota }));
  const termos = (db.prepare('SELECT id, modelo, titulo, assinado_em, revogado_em FROM termos WHERE cliente_id = ? ORDER BY assinado_em DESC').all(clienteId) as
    { id: string; modelo: ModeloTermo; titulo: string; assinado_em: string; revogado_em: string | null }[])
    .map<TermoDTO>(t => ({ id: t.id, modelo: t.modelo, titulo: t.titulo, assinadoEm: t.assinado_em, revogadoEm: t.revogado_em }));
  const sessoesPorArea = [...porArea.entries()].map(([area, datas]) => ({ area, sessoes: datas.length, ultima: [...datas].sort().at(-1)! }))
    .sort((a, b) => b.ultima.localeCompare(a.ultima));
  return {
    clienteId: c.id, nome: c.nome, telefone: c.telefone, ficha, alertas: alertasDaFicha(ficha),
    fotos, registros, planos, avaliacoes, termos, sessoesPorArea,
    autorizaImagem: termos.some(t => t.modelo === 'imagem' && !t.revogadoEm),
  };
}

/** Saúde e sessão de um atendimento (para o card do atendimento e o registro da sessão). */
export function saudeDoAtendimento(db: Banco, atendimentoId: string, agoraMs: number) {
  const a = exigirAtendimento(db, atendimentoId);
  const ficha = lerFicha(db, a.cliente_id, agoraMs);
  const cat = categoriasDoAtendimento(db, atendimentoId);
  const termos = db.prepare('SELECT modelo FROM termos WHERE cliente_id = ? AND revogado_em IS NULL').all(a.cliente_id) as { modelo: string }[];
  return {
    ficha: ficha ? { conferida: ficha.conferida, vencida: ficha.vencida, atualizadaEm: ficha.atualizadaEm } : null,
    alertas: alertasDaFicha(ficha, cat.categorias),
    categorias: cat.categorias,
    cuidados: cat.cuidados,
    checagem: lerChecagem(db, atendimentoId),
    registros: registrosDoAtendimento(db, atendimentoId),
    ultimos: ultimosPorArea(db, a.cliente_id, a.inicio),
    fotos: (db.prepare('SELECT COUNT(*) AS n FROM fotos WHERE atendimento_id = ?').get(atendimentoId) as { n: number }).n,
    termosAssinados: termos.map(t => t.modelo),
    posPerguntado: !!(db.prepare('SELECT pos_perguntado FROM atendimentos WHERE id = ?').get(atendimentoId) as { pos_perguntado: number }).pos_perguntado,
  };
}
