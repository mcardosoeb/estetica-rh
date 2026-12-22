/**
 * Bancos SQLite. Cada "mundo" tem o seu arquivo e eles nunca se misturam:
 *   demo.db  -> demonstração com dados fictícios
 *   real.db  -> dados reais da clínica
 *   sistema.db -> sessões de login e conexões com o Google (tokens criptografados)
 */
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { ambiente } from './ambiente';
import { novoId } from './ids';
import { categoriaPeloNome } from '@/lib/evolucao';

export type Mundo = 'demo' | 'real';
export type Banco = Database.Database;

export const MIGRACOES_MUNDO: string[] = [
  `
  CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
  CREATE TABLE procedimentos (
    id TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    preco INTEGER NOT NULL CHECK (preco >= 0),
    tempo_medio INTEGER NOT NULL CHECK (tempo_medio BETWEEN 5 AND 600),
    ativo INTEGER NOT NULL DEFAULT 1,
    criado_em TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  CREATE TABLE clientes (
    id TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    nome_busca TEXT NOT NULL,
    telefone TEXT,
    observacao TEXT,
    criado_em TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  CREATE INDEX clientes_busca ON clientes(nome_busca);
  CREATE TABLE tempos_cliente (
    cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    chave TEXT NOT NULL,
    minutos INTEGER NOT NULL,
    origem TEXT NOT NULL CHECK (origem IN ('manual', 'mais_rapido')),
    atualizado_em TEXT NOT NULL,
    PRIMARY KEY (cliente_id, chave)
  );
  CREATE TABLE atendimentos (
    id TEXT PRIMARY KEY,
    cliente_id TEXT NOT NULL REFERENCES clientes(id),
    chave TEXT NOT NULL,
    inicio TEXT NOT NULL,
    fim TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('marcado', 'em_atendimento', 'finalizado', 'faltou', 'cancelado')),
    real_inicio TEXT,
    real_fim TEXT,
    medicao_valida INTEGER,
    preco INTEGER NOT NULL,
    valor INTEGER,
    pagamento TEXT CHECK (pagamento IN ('pix', 'dinheiro', 'cartao', 'depois')),
    pago_em TEXT,
    duracao_sugerida INTEGER,
    google_id TEXT UNIQUE,
    google_etag TEXT,
    google_sync TEXT NOT NULL DEFAULT 'local' CHECK (google_sync IN ('local', 'pendente', 'ok', 'erro')),
    google_erro TEXT,
    convertido INTEGER NOT NULL DEFAULT 0,
    observacao TEXT,
    criado_em TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  CREATE INDEX atend_inicio ON atendimentos(inicio);
  CREATE INDEX atend_cliente ON atendimentos(cliente_id, inicio);
  CREATE TABLE atendimento_procedimentos (
    atendimento_id TEXT NOT NULL REFERENCES atendimentos(id) ON DELETE CASCADE,
    procedimento_id TEXT NOT NULL REFERENCES procedimentos(id),
    ordem INTEGER NOT NULL,
    preco INTEGER NOT NULL,
    tempo INTEGER NOT NULL,
    PRIMARY KEY (atendimento_id, procedimento_id)
  );
  -- despesas: não é mais usada (o app registra atendimentos e ganhos, 20/12); fica para não quebrar bancos antigos.
  CREATE TABLE despesas (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    descricao TEXT NOT NULL,
    valor INTEGER NOT NULL CHECK (valor >= 0),
    criado_em TEXT NOT NULL
  );
  CREATE INDEX despesas_data ON despesas(data);
  CREATE TABLE dias_especiais (
    data TEXT PRIMARY KEY,
    folga INTEGER NOT NULL DEFAULT 0,
    abre INTEGER,
    fecha INTEGER,
    almoco_ini INTEGER,
    almoco_fim INTEGER,
    rotulo TEXT
  );
  CREATE TABLE eventos_google (
    google_id TEXT PRIMARY KEY,
    etag TEXT,
    titulo TEXT,
    inicio TEXT,
    fim TEXT,
    data_ini TEXT,
    data_fim TEXT,
    dia_inteiro INTEGER NOT NULL DEFAULT 0,
    livre INTEGER NOT NULL DEFAULT 0,
    recorrente INTEGER NOT NULL DEFAULT 0,
    origem TEXT NOT NULL DEFAULT 'google' CHECK (origem IN ('google', 'demo')),
    atendimento_id TEXT,
    atualizado TEXT
  );
  CREATE INDEX evg_inicio ON eventos_google(inicio);
  CREATE INDEX evg_data ON eventos_google(data_ini);
  CREATE TABLE fila_google (
    atendimento_id TEXT PRIMARY KEY,
    acao TEXT NOT NULL CHECK (acao IN ('criar', 'atualizar', 'apagar')),
    tentativas INTEGER NOT NULL DEFAULT 0,
    proxima_em TEXT NOT NULL,
    ultimo_erro TEXT,
    criado_em TEXT NOT NULL
  );
  CREATE TABLE avisos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    texto TEXT NOT NULL,
    criado_em TEXT NOT NULL,
    lido INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE desfazer (
    token TEXT PRIMARY KEY,
    atendimento_id TEXT NOT NULL,
    dados TEXT NOT NULL,
    criado_em TEXT NOT NULL
  );
  `,
  // Google Agenda: versão de cada pendência (para não perder uma mudança feita durante o envio),
  // o último horário confirmado no Google (para saber quem mudou o quê numa edição simultânea)
  // e em qual agenda o evento está (se ela trocar de agenda, os próximos são levados para a nova).
  `
  ALTER TABLE fila_google ADD COLUMN versao INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE atendimentos ADD COLUMN google_inicio TEXT;
  ALTER TABLE atendimentos ADD COLUMN google_fim TEXT;
  ALTER TABLE atendimentos ADD COLUMN google_agenda TEXT;
  `,
  // Agendamento pela cliente (link público): de onde veio o atendimento e se ela já viu.
  `
  ALTER TABLE atendimentos ADD COLUMN origem TEXT NOT NULL DEFAULT 'app' CHECK (origem IN ('app', 'link'));
  ALTER TABLE atendimentos ADD COLUMN visto INTEGER NOT NULL DEFAULT 1;
  `,
  // evolução da cliente (22/12): ficha de saúde, fotos, registro das sessões, planos, notas da pele e termos
  `
  ALTER TABLE procedimentos ADD COLUMN categoria TEXT CHECK (categoria IN ('led', 'laser', 'facial', 'outro'));
  ALTER TABLE procedimentos ADD COLUMN cuidados TEXT;
  ALTER TABLE atendimentos ADD COLUMN checagem TEXT;
  ALTER TABLE atendimentos ADD COLUMN pos_perguntado INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE fichas (
    cliente_id TEXT PRIMARY KEY REFERENCES clientes(id) ON DELETE CASCADE,
    respostas TEXT NOT NULL,
    fototipo INTEGER CHECK (fototipo BETWEEN 1 AND 6),
    tipo_pele TEXT,
    pelo_cor TEXT,
    pelo_espessura TEXT,
    origem TEXT NOT NULL CHECK (origem IN ('app', 'cliente')),
    conferida INTEGER NOT NULL DEFAULT 1,
    atualizado_em TEXT NOT NULL
  );
  CREATE TABLE fotos (
    id TEXT PRIMARY KEY,
    cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    atendimento_id TEXT REFERENCES atendimentos(id) ON DELETE SET NULL,
    area TEXT NOT NULL,
    data TEXT NOT NULL,
    tirada_em TEXT NOT NULL,
    largura INTEGER NOT NULL,
    altura INTEGER NOT NULL,
    imagem BLOB NOT NULL,
    miniatura BLOB NOT NULL
  );
  CREATE INDEX fotos_cliente ON fotos(cliente_id, area, tirada_em);
  CREATE TABLE registros (
    id TEXT PRIMARY KEY,
    atendimento_id TEXT NOT NULL REFERENCES atendimentos(id) ON DELETE CASCADE,
    cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    area TEXT NOT NULL,
    parametros TEXT,
    reacoes TEXT,
    dor INTEGER CHECK (dor BETWEEN 0 AND 10),
    reducao INTEGER CHECK (reducao BETWEEN 0 AND 100),
    nota TEXT,
    criado_em TEXT NOT NULL,
    UNIQUE (atendimento_id, area)
  );
  CREATE INDEX registros_cliente ON registros(cliente_id, area);
  CREATE TABLE planos (
    id TEXT PRIMARY KEY,
    cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    area TEXT NOT NULL,
    categoria TEXT NOT NULL,
    total INTEGER NOT NULL CHECK (total BETWEEN 1 AND 60),
    intervalo INTEGER NOT NULL CHECK (intervalo BETWEEN 1 AND 365),
    feitas_antes INTEGER NOT NULL DEFAULT 0 CHECK (feitas_antes BETWEEN 0 AND 60),
    meta TEXT,
    ativo INTEGER NOT NULL DEFAULT 1,
    criado_em TEXT NOT NULL
  );
  CREATE TABLE avaliacoes (
    id TEXT PRIMARY KEY,
    cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    notas TEXT NOT NULL,
    nota TEXT,
    criado_em TEXT NOT NULL
  );
  CREATE TABLE termos (
    id TEXT PRIMARY KEY,
    cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    modelo TEXT NOT NULL,
    titulo TEXT NOT NULL,
    texto TEXT NOT NULL,
    assinatura BLOB NOT NULL,
    assinado_em TEXT NOT NULL,
    revogado_em TEXT
  );
  CREATE TABLE convites_ficha (
    hash TEXT PRIMARY KEY,
    cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    criado_em TEXT NOT NULL,
    expira_em TEXT NOT NULL,
    usado_em TEXT
  );
  `,
];

/** Versão do banco de um mundo (quantas migrações existem). Uma cópia mais nova que isso não pode ser restaurada. */
export const VERSAO_MUNDO = MIGRACOES_MUNDO.length;

const MIGRACOES_SISTEMA: string[] = [
  `
  CREATE TABLE sessoes (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    criada_em TEXT NOT NULL,
    expira_em TEXT NOT NULL,
    ultimo_uso TEXT NOT NULL
  );
  CREATE TABLE conexoes_google (
    mundo TEXT PRIMARY KEY CHECK (mundo IN ('demo', 'real')),
    email TEXT,
    refresh_cifrado TEXT NOT NULL,
    access_cifrado TEXT,
    access_expira TEXT,
    escopos TEXT,
    calendario_id TEXT,
    calendario_nome TEXT,
    conectado_em TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'ok' CHECK (estado IN ('ok', 'reconectar')),
    erro TEXT
  );
  CREATE TABLE oauth_estados (
    estado TEXT PRIMARY KEY,
    proposito TEXT NOT NULL,
    verificador TEXT NOT NULL,
    criado_em TEXT NOT NULL
  );
  `,
];

export function migrar(db: Banco, migracoes: string[]): void {
  const versao = db.pragma('user_version', { simple: true }) as number;
  for (let v = versao; v < migracoes.length; v++) {
    db.transaction(() => {
      db.exec(migracoes[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}

function abrir(arquivo: string, migracoes: string[]): Banco {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const db = new Database(arquivo);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrar(db, migracoes);
  return db;
}

type Cache = { bancos: Map<string, Banco> };
const g = globalThis as unknown as { __agendaBancos?: Cache };
const cache: Cache = g.__agendaBancos ?? (g.__agendaBancos = { bancos: new Map() });

export function arquivoDoMundo(mundo: Mundo): string {
  return path.join(ambiente.pastaDados, mundo === 'demo' ? 'demo.db' : 'real.db');
}

/** Abre (ou reaproveita) o banco de um mundo. Um banco novo ganha um id próprio. */
export function bancoDoMundo(mundo: Mundo): Banco {
  const arquivo = arquivoDoMundo(mundo);
  let db = cache.bancos.get(arquivo);
  if (!db || !db.open) {
    db = abrir(arquivo, MIGRACOES_MUNDO);
    garantirIdDoMundo(db);
    preencherCategorias(db);
    cache.bancos.set(arquivo, db);
  }
  return db;
}

export function bancoDoSistema(): Banco {
  const arquivo = path.join(ambiente.pastaDados, 'sistema.db');
  let db = cache.bancos.get(arquivo);
  if (!db || !db.open) {
    db = abrir(arquivo, MIGRACOES_SISTEMA);
    cache.bancos.set(arquivo, db);
  }
  return db;
}

/** Fecha e esquece um banco (usado para recriar a demonstração e para restaurar cópia). */
export function fecharMundo(mundo: Mundo): void {
  const arquivo = arquivoDoMundo(mundo);
  const db = cache.bancos.get(arquivo);
  if (db?.open) db.close();
  cache.bancos.delete(arquivo);
}

/** Banco em memória (testes). */
export function bancoEmMemoria(): Banco {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  migrar(db, MIGRACOES_MUNDO);
  garantirIdDoMundo(db);
  preencherCategorias(db);
  return db;
}

export function sistemaEmMemoria(): Banco {
  const db = new Database(':memory:');
  migrar(db, MIGRACOES_SISTEMA);
  return db;
}

export function lerConfig(db: Banco, chave: string): string | null {
  const r = db.prepare('SELECT valor FROM config WHERE chave = ?').get(chave) as { valor: string } | undefined;
  return r ? r.valor : null;
}

export function gravarConfig(db: Banco, chave: string, valor: string | null): void {
  if (valor === null) db.prepare('DELETE FROM config WHERE chave = ?').run(chave);
  else db.prepare('INSERT INTO config (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor').run(chave, valor);
}

/** Procedimentos sem tipo (criados antes da evolução da cliente): palpite pelo nome; ela pode trocar. */
export function preencherCategorias(db: Banco): void {
  const sem = db.prepare('SELECT id, nome FROM procedimentos WHERE categoria IS NULL').all() as { id: string; nome: string }[];
  const upd = db.prepare('UPDATE procedimentos SET categoria = ? WHERE id = ?');
  for (const p of sem) upd.run(categoriaPeloNome(p.nome), p.id);
}

function garantirIdDoMundo(db: Banco): void {
  if (!lerConfig(db, 'mundo_id')) gravarConfig(db, 'mundo_id', novoId());
}

export function idDoMundo(db: Banco): string {
  return lerConfig(db, 'mundo_id')!;
}
