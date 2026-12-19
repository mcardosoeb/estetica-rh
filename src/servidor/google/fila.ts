/**
 * Fila de gravações no Google Agenda. Cada atendimento tem no máximo uma pendência (a mais recente vale).
 * Se a gravação falhar, o atendimento fica "pendente" na tela e o app tenta de novo; nunca finge que deu certo.
 * Cada mudança na pendência ganha uma versão nova: se ela mudar enquanto o envio está no ar,
 * a sincronização não apaga a pendência nova por engano.
 */
import { randomInt } from 'node:crypto';
import { isoDe } from '@/lib/tempo';
import { bancoDoSistema, type Banco, type Mundo } from '../banco';

export type AcaoGoogle = 'criar' | 'atualizar' | 'apagar';

/** Este mundo grava no Google? (tem conta conectada e agenda escolhida) */
export function sincronizaComGoogle(mundo: Mundo): boolean {
  try {
    const r = bancoDoSistema().prepare('SELECT calendario_id FROM conexoes_google WHERE mundo = ?').get(mundo) as { calendario_id: string | null } | undefined;
    return !!r?.calendario_id;
  } catch {
    return false;
  }
}

const novaVersao = () => randomInt(1, 2 ** 47);

function gravarPendencia(db: Banco, atendimentoId: string, acao: AcaoGoogle, agoraMs: number): void {
  db.prepare(`INSERT INTO fila_google (atendimento_id, acao, tentativas, proxima_em, criado_em, versao) VALUES (?, ?, 0, ?, ?, ?)
    ON CONFLICT(atendimento_id) DO UPDATE SET acao = excluded.acao, tentativas = 0, proxima_em = excluded.proxima_em, ultimo_erro = NULL, versao = excluded.versao`)
    .run(atendimentoId, acao, isoDe(agoraMs), isoDe(agoraMs), novaVersao());
}

export function enfileirar(db: Banco, atendimentoId: string, acao: AcaoGoogle, agoraMs: number): void {
  const at = db.prepare('SELECT google_sync, google_id FROM atendimentos WHERE id = ?').get(atendimentoId) as { google_sync: string; google_id: string | null } | undefined;
  if (!at || at.google_sync === 'local') return;
  const atual = db.prepare('SELECT acao FROM fila_google WHERE atendimento_id = ?').get(atendimentoId) as { acao: AcaoGoogle } | undefined;
  let nova: AcaoGoogle | null = acao;
  if (atual) {
    if (atual.acao === 'criar' && acao === 'atualizar') nova = 'criar';
    else if (atual.acao === 'criar' && acao === 'apagar' && !at.google_id) nova = null; // nunca chegou ao Google
    else if (atual.acao === 'apagar' && acao === 'atualizar') nova = 'apagar';
  }
  if (nova === null) {
    db.prepare('DELETE FROM fila_google WHERE atendimento_id = ?').run(atendimentoId);
    db.prepare("UPDATE atendimentos SET google_sync = 'local', google_erro = NULL WHERE id = ?").run(atendimentoId);
    return;
  }
  gravarPendencia(db, atendimentoId, nova, agoraMs);
  db.prepare("UPDATE atendimentos SET google_sync = 'pendente', google_erro = NULL WHERE id = ?").run(atendimentoId);
}

/**
 * O atendimento sumiu do app (Desfazer logo depois de marcar), mas o evento pode já estar no Google:
 * fica só a pendência de apagar (o evento tem o mesmo id do atendimento).
 */
export function enfileirarApagarOrfao(db: Banco, atendimentoId: string, agoraMs: number): void {
  gravarPendencia(db, atendimentoId, 'apagar', agoraMs);
}

/** Pede para tentar de novo agora o que deu erro ou está esperando. */
export function tentarDeNovo(db: Banco, agoraMs: number): number {
  return db.prepare('UPDATE fila_google SET tentativas = 0, proxima_em = ? WHERE proxima_em > ?').run(isoDe(agoraMs), isoDe(agoraMs)).changes;
}

export function pendencias(db: Banco): { pendentes: number; comErro: number } {
  const r = db.prepare("SELECT SUM(google_sync = 'pendente') AS p, SUM(google_sync = 'erro') AS e FROM atendimentos").get() as { p: number | null; e: number | null };
  return { pendentes: r.p ?? 0, comErro: r.e ?? 0 };
}
