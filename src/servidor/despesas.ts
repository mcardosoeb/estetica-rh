/** Despesas: cadastro simples (data, descrição e valor) para os Resultados mostrarem o lucro. */
import { isoDe } from '@/lib/tempo';
import { limparNome } from '@/lib/texto';
import { ErroAgenda } from './acoes';
import type { Banco } from './banco';
import { novoId } from './ids';

export interface DadosDespesa {
  data: string;
  descricao: string;
  valor: number;
}

export function salvarDespesa(db: Banco, d: DadosDespesa & { id?: string }, agoraMs: number): string {
  const descricao = limparNome(d.descricao);
  if (d.id) {
    const r = db.prepare('UPDATE despesas SET data = ?, descricao = ?, valor = ? WHERE id = ?').run(d.data, descricao, Math.round(d.valor), d.id);
    if (!r.changes) throw new ErroAgenda('nao_encontrado', 'Essa despesa não existe mais.', 404);
    return d.id;
  }
  const id = novoId();
  db.prepare('INSERT INTO despesas (id, data, descricao, valor, criado_em) VALUES (?, ?, ?, ?, ?)').run(id, d.data, descricao, Math.round(d.valor), isoDe(agoraMs));
  return id;
}

export function apagarDespesa(db: Banco, id: string): void {
  const r = db.prepare('DELETE FROM despesas WHERE id = ?').run(id);
  if (!r.changes) throw new ErroAgenda('nao_encontrado', 'Essa despesa não existe mais.', 404);
}
