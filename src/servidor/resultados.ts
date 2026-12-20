/**
 * Resultados do período: lê o banco do mundo e entrega para as contas puras de `src/lib/resultados.ts`.
 */
import type { Intervalo } from '@/lib/horarios';
import { montarResultados, periodo, type AtResultado, type DiaResultado, type ProcAt } from '@/lib/resultados';
import { deLocal, isoDe, minutosNoDia, msDe, paraLocal, somarDias, type DataLocal } from '@/lib/tempo';
import type { DespesaDTO, ModoPeriodo, ResultadosDTO } from '@/lib/tipos';
import type { StatusAtendimento } from '@/lib/dia';
import { expedienteDoDia, intervaloEntre, menorProcedimento } from './agenda';
import type { Banco } from './banco';

interface LinhaAt {
  id: string; chave: string; inicio: string; fim: string; status: StatusAtendimento;
  real_inicio: string | null; real_fim: string | null; medicao_valida: number | null;
  preco: number; valor: number | null; pago_em: string | null;
}

/** Atendimentos que começam no intervalo, com os procedimentos (preço e tempo de cada um na marcação). */
export function atendimentosDoPeriodo(db: Banco, deMs: number, ateMs: number): AtResultado[] {
  const de = isoDe(deMs);
  const ate = isoDe(ateMs);
  const linhas = db.prepare(`SELECT id, chave, inicio, fim, status, real_inicio, real_fim, medicao_valida, preco, valor, pago_em
    FROM atendimentos WHERE inicio >= ? AND inicio < ? ORDER BY inicio`).all(de, ate) as LinhaAt[];
  const procs = db.prepare(`SELECT ap.atendimento_id AS at, p.id, p.nome, ap.preco, ap.tempo
    FROM atendimento_procedimentos ap
    JOIN procedimentos p ON p.id = ap.procedimento_id
    JOIN atendimentos a ON a.id = ap.atendimento_id
    WHERE a.inicio >= ? AND a.inicio < ? ORDER BY ap.atendimento_id, ap.ordem`).all(de, ate) as (ProcAt & { at: string })[];
  const porAt = new Map<string, ProcAt[]>();
  for (const p of procs) {
    const lista = porAt.get(p.at) ?? [];
    lista.push({ id: p.id, nome: p.nome, preco: p.preco, tempo: p.tempo });
    porAt.set(p.at, lista);
  }
  return linhas.map(l => {
    const data = paraLocal(msDe(l.inicio)).data;
    return {
      id: l.id,
      chave: l.chave,
      data,
      inicio: minutosNoDia(l.inicio, data),
      fim: minutosNoDia(l.fim, data),
      status: l.status,
      realInicio: l.real_inicio ? minutosNoDia(l.real_inicio, data) : null,
      realFim: l.real_fim ? minutosNoDia(l.real_fim, data) : null,
      medicaoValida: l.medicao_valida == null ? null : l.medicao_valida === 1,
      preco: l.preco,
      valor: l.valor,
      pago: !!l.pago_em,
      procedimentos: porAt.get(l.id) ?? [],
    };
  });
}

/** Compromissos que ocupam horário (Google), por dia, em minutos. Dia inteiro ocupado bloqueia o dia todo. */
function bloqueiosPorDia(db: Banco, de: DataLocal, ate: DataLocal): Map<DataLocal, Intervalo[]> {
  const mapa = new Map<DataLocal, Intervalo[]>();
  const add = (data: DataLocal, i: Intervalo) => {
    const lista = mapa.get(data) ?? [];
    lista.push(i);
    mapa.set(data, lista);
  };
  const comHora = db.prepare(`SELECT inicio, fim FROM eventos_google
    WHERE dia_inteiro = 0 AND livre = 0 AND atendimento_id IS NULL AND inicio < ? AND fim > ?`)
    .all(isoDe(deLocal(somarDias(ate, 1), 0)), isoDe(deLocal(de, 0))) as { inicio: string; fim: string }[];
  for (const ev of comHora) {
    let data = paraLocal(msDe(ev.inicio)).data;
    if (data < de) data = de;
    const ultimo = paraLocal(msDe(ev.fim) - 1).data;
    for (let i = 0; data <= ultimo && data <= ate && i < 400; i++, data = somarDias(data, 1)) {
      add(data, [Math.max(0, minutosNoDia(ev.inicio, data)), Math.min(1440, minutosNoDia(ev.fim, data))]);
    }
  }
  const inteiros = db.prepare(`SELECT data_ini, data_fim FROM eventos_google
    WHERE dia_inteiro = 1 AND livre = 0 AND atendimento_id IS NULL AND data_ini <= ? AND data_fim > ?`)
    .all(ate, de) as { data_ini: string; data_fim: string }[];
  for (const ev of inteiros) {
    for (let data = ev.data_ini < de ? de : ev.data_ini, i = 0; data < ev.data_fim && data <= ate && i < 400; i++, data = somarDias(data, 1)) {
      add(data, [0, 1440]);
    }
  }
  return mapa;
}

function recebidoEntre(db: Banco, deMs: number, ateMs: number): number {
  const r = db.prepare(`SELECT COALESCE(SUM(COALESCE(valor, preco)), 0) AS total FROM atendimentos
    WHERE status = 'finalizado' AND pago_em IS NOT NULL AND pago_em >= ? AND pago_em < ?`).get(isoDe(deMs), isoDe(ateMs)) as { total: number };
  return r.total;
}

export function despesasEntre(db: Banco, de: DataLocal, ate: DataLocal): DespesaDTO[] {
  return db.prepare('SELECT id, data, descricao, valor FROM despesas WHERE data >= ? AND data <= ? ORDER BY data DESC, criado_em DESC')
    .all(de, ate) as DespesaDTO[];
}

export function sugestoesDespesa(db: Banco): string[] {
  return (db.prepare('SELECT descricao FROM despesas GROUP BY descricao ORDER BY MAX(data) DESC LIMIT 20').all() as { descricao: string }[])
    .map(r => r.descricao);
}

export function resultados(db: Banco, agoraMs: number, pedido: { modo: ModoPeriodo; referencia: DataLocal | null; ate: DataLocal | null }): ResultadosDTO {
  const agora = paraLocal(agoraMs);
  const hoje = agora.data;
  const per = periodo(pedido.modo, pedido.referencia ?? hoje, hoje, pedido.ate);

  const deMs = deLocal(per.de, 0);
  const contadoAteMs = Math.min(deLocal(somarDias(per.ateContado, 1), 0), agoraMs);
  // o anterior é cortado na mesma hora do dia quando o período atual ainda está acontecendo
  const antDeMs = deLocal(per.anterior.de, 0);
  const antAteMs = per.emAndamento ? deLocal(per.anterior.ate, Math.floor(agora.min)) : deLocal(somarDias(per.anterior.ate, 1), 0);

  const dias: DiaResultado[] = [];
  if (!per.futuro) {
    const ats = atendimentosDoPeriodo(db, deMs, deLocal(somarDias(per.ateContado, 1), 0));
    const bloqueios = bloqueiosPorDia(db, per.de, per.ateContado);
    for (let data = per.de, i = 0; data <= per.ateContado && i < 400; i++, data = somarDias(data, 1)) {
      dias.push({
        data,
        expediente: expedienteDoDia(db, data).expediente,
        limite: data === hoje ? agora.min : 1440,
        bloqueios: bloqueios.get(data) ?? [],
        atendimentos: ats.filter(a => a.data === data),
      });
    }
  }

  const primeiro = (db.prepare('SELECT MIN(inicio) AS m FROM atendimentos').get() as { m: string | null }).m;
  // comparação só quando o app já estava em uso no começo do período anterior (com 2 dias de folga)
  const anteriorTemDados = primeiro != null && msDe(primeiro) < deLocal(somarDias(per.anterior.de, 3), 0);
  const feitosAnterior = (db.prepare(`SELECT COUNT(*) AS n FROM atendimentos WHERE status = 'finalizado' AND inicio >= ? AND inicio < ?`)
    .get(isoDe(antDeMs), isoDe(antAteMs)) as { n: number }).n;

  return montarResultados({
    periodo: per,
    dias,
    recebido: per.futuro ? 0 : recebidoEntre(db, deMs, contadoAteMs),
    recebidoAnterior: recebidoEntre(db, antDeMs, antAteMs),
    feitosAnterior,
    anteriorTemDados,
    despesas: despesasEntre(db, per.de, per.ate),
    sugestoesDespesa: sugestoesDespesa(db),
    intervaloEntre: intervaloEntre(db),
    menorProcedimento: menorProcedimento(db),
  });
}
