/**
 * Dados: planilhas (CSV) para abrir no Excel ou no Google Planilhas, cópia de segurança do banco
 * e restauração de uma cópia (só nos dados reais; a demonstração nunca recebe dados de verdade).
 */
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataCompleta, msDe, paraLocal } from '@/lib/tempo';
import type { Mundo } from '@/lib/tipos';
import { ErroAgenda } from './acoes';
import { ambiente } from './ambiente';
import { arquivoDoMundo, bancoDoMundo, fecharMundo, gravarConfig, VERSAO_MUNDO, type Banco } from './banco';
import { esperarRodada } from './google/sincronizar';
import { novoId } from './ids';
import { registrar } from './log';

export type TipoPlanilha = 'atendimentos' | 'clientes' | 'despesas';

const SITUACAO: Record<string, string> = {
  marcado: 'Marcado', em_atendimento: 'Em atendimento', finalizado: 'Finalizado', faltou: 'Faltou', cancelado: 'Cancelado',
};
const PAGAMENTO: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', depois: 'Pagar depois' };

type Celula = string | number | null | undefined;

/** Texto digitado por ela que começa com = + - @ viraria fórmula na planilha: vai com um apóstrofo na frente. */
function texto(v: string | null | undefined): string {
  if (!v) return '';
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

const dinheiro = (centavos: number | null | undefined) => (centavos == null ? '' : (centavos / 100).toFixed(2).replace('.', ','));
const pad = (n: number) => String(n).padStart(2, '0');

function dataHora(iso: string | null): { data: string; hora: string } {
  if (!iso) return { data: '', hora: '' };
  const l = paraLocal(msDe(iso));
  const m = Math.floor(l.min + 1e-6);
  return { data: dataCompleta(l.data), hora: `${pad(Math.floor(m / 60))}:${pad(m % 60)}` };
}

/** CSV no jeito do Excel brasileiro: ponto e vírgula, vírgula decimal, UTF-8 com BOM. */
export function paraCsv(linhas: Celula[][]): string {
  const celula = (v: Celula) => {
    if (v == null) return '';
    const s = String(v);
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `\uFEFF${linhas.map(l => l.map(celula).join(';')).join('\r\n')}\r\n`;
}

export function planilha(db: Banco, tipo: TipoPlanilha): string {
  if (tipo === 'clientes') {
    const linhas = db.prepare(`SELECT c.nome, c.telefone, c.observacao,
        (SELECT COUNT(*) FROM atendimentos a WHERE a.cliente_id = c.id AND a.status = 'finalizado') AS feitos,
        (SELECT MAX(a.inicio) FROM atendimentos a WHERE a.cliente_id = c.id AND a.status = 'finalizado') AS ultimo
      FROM clientes c ORDER BY c.nome_busca`).all() as { nome: string; telefone: string | null; observacao: string | null; feitos: number; ultimo: string | null }[];
    return paraCsv([
      ['Nome', 'Telefone', 'Observação', 'Atendimentos', 'Último atendimento'],
      ...linhas.map(l => [texto(l.nome), texto(l.telefone), texto(l.observacao), l.feitos, dataHora(l.ultimo).data]),
    ]);
  }
  if (tipo === 'despesas') {
    const linhas = db.prepare('SELECT data, descricao, valor FROM despesas ORDER BY data, criado_em').all() as { data: string; descricao: string; valor: number }[];
    return paraCsv([['Data', 'Descrição', 'Valor (R$)'], ...linhas.map(l => [dataCompleta(l.data), texto(l.descricao), dinheiro(l.valor)])]);
  }
  const linhas = db.prepare(`SELECT a.inicio, a.fim, a.status, a.real_inicio, a.real_fim, a.preco, a.valor, a.pagamento, a.pago_em, a.observacao,
      c.nome AS cliente,
      (SELECT group_concat(p.nome, ' + ') FROM (SELECT ap.procedimento_id FROM atendimento_procedimentos ap WHERE ap.atendimento_id = a.id ORDER BY ap.ordem) x
         JOIN procedimentos p ON p.id = x.procedimento_id) AS procedimentos
    FROM atendimentos a JOIN clientes c ON c.id = a.cliente_id ORDER BY a.inicio`).all() as {
      inicio: string; fim: string; status: string; real_inicio: string | null; real_fim: string | null; preco: number; valor: number | null;
      pagamento: string | null; pago_em: string | null; observacao: string | null; cliente: string; procedimentos: string | null;
    }[];
  return paraCsv([
    ['Data', 'Início', 'Fim', 'Cliente', 'Procedimentos', 'Situação', 'Início real', 'Fim real', 'Preço (R$)', 'Valor cobrado (R$)', 'Pagamento', 'Pago em', 'Observação'],
    ...linhas.map(l => {
      const ini = dataHora(l.inicio);
      const pago = dataHora(l.pago_em);
      return [
        ini.data, ini.hora, dataHora(l.fim).hora, texto(l.cliente), texto(l.procedimentos), SITUACAO[l.status] ?? l.status,
        dataHora(l.real_inicio).hora, dataHora(l.real_fim).hora, dinheiro(l.preco), dinheiro(l.valor),
        l.pagamento ? (PAGAMENTO[l.pagamento] ?? l.pagamento) : '', pago.data ? `${pago.data} ${pago.hora}` : '', texto(l.observacao),
      ];
    }),
  ]);
}

/** Cópia completa e consistente do banco do mundo (pode ser feita com o app em uso). */
export async function gerarCopia(mundo: Mundo): Promise<Buffer> {
  const tmp = path.join(os.tmpdir(), `encaixe-copia-${novoId()}.db`);
  try {
    await bancoDoMundo(mundo).backup(tmp);
    return fs.readFileSync(tmp);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

const CABECALHO_SQLITE = 'SQLite format 3\u0000';
const TABELAS = ['config', 'procedimentos', 'clientes', 'atendimentos', 'atendimento_procedimentos', 'despesas'];

function removerArquivo(arquivo: string) {
  for (const extra of ['', '-wal', '-shm', '-journal']) fs.rmSync(arquivo + extra, { force: true });
}

/** Confere se o arquivo é uma cópia deste app que dá para restaurar no mundo pedido. */
export function conferirCopia(arquivo: string, mundo: Mundo): void {
  let db: Banco;
  try {
    db = new Database(arquivo, { fileMustExist: true });
  } catch {
    throw new ErroAgenda('copia', 'Esse arquivo não é uma cópia de segurança do app.');
  }
  try {
    let integro = false;
    try {
      integro = db.pragma('integrity_check', { simple: true }) === 'ok';
    } catch {
      integro = false;
    }
    if (!integro) throw new ErroAgenda('copia', 'Esse arquivo está danificado. Tente outra cópia.');
    const versao = db.pragma('user_version', { simple: true }) as number;
    const tabelas = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(t => t.name));
    if (versao < 1 || !TABELAS.every(t => tabelas.has(t))) throw new ErroAgenda('copia', 'Esse arquivo não é uma cópia de segurança do app.');
    if (versao > VERSAO_MUNDO) throw new ErroAgenda('copia', 'Essa cópia é de uma versão mais nova do app. Atualize o app antes de restaurar.');
    const demo = db.prepare("SELECT 1 FROM config WHERE chave = 'demo_tipo'").get();
    if (mundo === 'real' && demo) throw new ErroAgenda('copia', 'Essa cópia é da demonstração, com dados fictícios. Escolha uma cópia dos dados reais.');
  } finally {
    db.close();
  }
}

/**
 * Troca o banco do mundo pela cópia enviada. Antes, guarda o banco atual na pasta de dados (precaução).
 * Só para os dados reais: a demonstração é aberta e nunca pode receber dados de verdade.
 */
export async function restaurarCopia(mundo: Mundo, bytes: Uint8Array, agoraMs: number): Promise<{ guardada: string }> {
  if (mundo !== 'real') throw new ErroAgenda('copia', 'Restaurar só existe nos dados reais. Entre com a conta Google para usar.', 403);
  if (bytes.length < 512 || Buffer.from(bytes.subarray(0, 16)).toString('latin1') !== CABECALHO_SQLITE) {
    throw new ErroAgenda('copia', 'Esse arquivo não é uma cópia de segurança do app.');
  }
  const tmp = path.join(ambiente.pastaDados, `restaurar-${novoId()}.db`);
  fs.writeFileSync(tmp, bytes);
  try {
    conferirCopia(tmp, mundo);
  } catch (e) {
    removerArquivo(tmp);
    throw e;
  }
  await esperarRodada(mundo);
  const carimbo = new Date(agoraMs).toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
  const guardada = path.join(ambiente.pastaDados, `${mundo}-antes-de-restaurar-${carimbo}.db`);
  await bancoDoMundo(mundo).backup(guardada);
  const atual = arquivoDoMundo(mundo);
  fecharMundo(mundo);
  removerArquivo(atual);
  fs.renameSync(tmp, atual);
  for (const extra of ['-wal', '-shm']) fs.rmSync(tmp + extra, { force: true });
  // abre de novo (aplica migrações, se a cópia for de uma versão anterior) e pede uma sincronização completa
  const db = bancoDoMundo(mundo);
  gravarConfig(db, 'google_sync_token', null);
  registrar('copia_restaurada', { mundo });
  return { guardada: path.basename(guardada) };
}
