/**
 * Escolher, trocar e largar a agenda do Google de um mundo.
 * - Primeira escolha (dados reais): os próximos atendimentos que já estavam no app vão para a agenda.
 *   Na demonstração, só vai para o Google o que for marcado depois de conectar.
 * - Troca: os próximos atendimentos criados pelo app são levados para a nova agenda (mesmo id, sem repetir).
 *   Eventos dela que viraram atendimento ficam onde estão.
 */
import { isoDe } from '@/lib/tempo';
import type { Mundo } from '@/lib/tipos';
import { ErroAgenda } from '../acoes';
import { gravarConfig, type Banco } from '../banco';
import { lerConexao } from './conexao';
import { enfileirar } from './fila';

/** Esquece o que veio da agenda antiga (compromissos e syncToken); o que é do app guarda onde está. */
function largarAgenda(db: Banco, anterior: string | null): void {
  if (anterior) db.prepare('UPDATE atendimentos SET google_agenda = ? WHERE google_id IS NOT NULL AND google_agenda IS NULL').run(anterior);
  db.prepare("DELETE FROM eventos_google WHERE origem = 'google' AND atendimento_id IS NULL").run();
  gravarConfig(db, 'google_sync_token', null);
}

export function escolherAgenda(sis: Banco, db: Banco, mundo: Mundo, agenda: { id: string; nome: string }, agoraMs: number): void {
  const c = lerConexao(mundo, sis);
  if (!c) throw new ErroAgenda('google', 'Conecte o Google Agenda primeiro.', 409);
  const anterior = c.calendario_id;
  if (anterior !== agenda.id) {
    db.transaction(() => {
      largarAgenda(db, anterior);
      const proximos = db.prepare("SELECT id, google_sync FROM atendimentos WHERE status = 'marcado' AND convertido = 0 AND fim > ?")
        .all(isoDe(agoraMs)) as { id: string; google_sync: string }[];
      for (const p of proximos) {
        if (p.google_sync === 'local') {
          if (mundo !== 'real') continue;
          db.prepare("UPDATE atendimentos SET google_sync = 'pendente' WHERE id = ?").run(p.id);
          enfileirar(db, p.id, 'criar', agoraMs);
        } else {
          enfileirar(db, p.id, 'atualizar', agoraMs);
        }
      }
    })();
  }
  sis.prepare('UPDATE conexoes_google SET calendario_id = ?, calendario_nome = ?, erro = NULL WHERE mundo = ?').run(agenda.id, agenda.nome, mundo);
}

/** Depois de desconectar: os compromissos daquela conta saem da agenda do app. */
export function aposDesconectar(db: Banco, anterior: string | null): void {
  db.transaction(() => largarAgenda(db, anterior))();
}
