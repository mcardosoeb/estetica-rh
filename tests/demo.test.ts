import { describe, expect, it } from 'vitest';
import { lerDia } from '@/lib/dia';
import { deLocal, paraLocal, somarDias } from '@/lib/tempo';
import { bancoEmMemoria } from '@/servidor/banco';
import { gerarDemo, relogioDemo } from '@/servidor/demo/gerador';
import { montarDia, sugestaoDuracao } from '@/servidor/agenda';

function gerar(data: string, min: number, tipo: 'comum' | 'led' = 'comum') {
  const db = bancoEmMemoria();
  const real = deLocal(data, min);
  const r = gerarDemo(db, real, tipo);
  const agora = real + r.offsetMs;
  const hoje = paraLocal(agora).data;
  return { db, r, agora, hoje, dia: montarDia(db, hoje, agora) };
}

const id = (db: ReturnType<typeof bancoEmMemoria>, tabela: 'clientes' | 'procedimentos', nome: string) =>
  (db.prepare(`SELECT id FROM ${tabela} WHERE nome = ?`).get(nome) as { id: string }).id;

describe('demonstração: o dia de hoje sempre tem o que mostrar', () => {
  // 16/12/2026 é quarta; 19/12 sábado; 20/12 domingo
  const casos: [string, number, boolean][] = [
    ['2026-12-16', 9 * 60 + 40, false],
    ['2026-12-16', 10 * 60 + 30, false],
    ['2026-12-16', 11 * 60 + 50, false],
    ['2026-12-16', 12 * 60 + 30, true], // almoço: simulado
    ['2026-12-16', 14 * 60, false],
    ['2026-12-16', 16 * 60 + 30, false],
    ['2026-12-16', 17 * 60 + 40, true],
    ['2026-12-16', 20 * 60, true],
    ['2026-12-16', 6 * 60, true],
    ['2026-12-19', 10 * 60, false], // sábado de manhã
    ['2026-12-19', 15 * 60, true], // sábado à tarde: simulado no sábado de manhã
    ['2026-12-20', 11 * 60, true], // domingo: vira segunda
  ];
  for (const [data, min, simulada] of casos) {
    it(`${data} ${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`, () => {
      const { r, dia, agora } = gerar(data, min);
      expect(r.simulada).toBe(simulada);
      const agoraMin = paraLocal(agora).min;
      const l = lerDia(dia.atendimentos, agoraMin);
      expect(l.finalizados.length).toBeGreaterThanOrEqual(1);
      expect(l.atual?.cliente).toBe('Patrícia Andrade');
      expect(l.proxima).not.toBeNull();
      expect(dia.livres.length).toBeGreaterThanOrEqual(1);
      expect(dia.compromissos.length).toBeGreaterThanOrEqual(1);
      // ninguém marcado em cima do almoço nem fora do expediente
      const exp = dia.expediente!;
      for (const a of dia.atendimentos) {
        expect(a.inicio).toBeGreaterThanOrEqual(exp.abre);
        expect(a.fim).toBeLessThanOrEqual(exp.fecha);
        if (exp.almoco) expect(a.inicio < exp.almoco[1] && a.fim > exp.almoco[0]).toBe(false);
      }
      // ninguém aparece duas vezes no mesmo dia
      const nomes = dia.atendimentos.map(a => a.cliente);
      expect(new Set(nomes).size).toBe(nomes.length);
    });
  }

  it('domingo mostra a segunda-feira seguinte', () => {
    const { hoje } = gerar('2026-12-20', 11 * 60);
    expect(hoje).toBe('2026-12-21');
  });
});

describe('demonstração: volume e histórico', () => {
  const { db, hoje, agora } = gerar('2026-12-16', 14 * 60 + 5);

  it('tem cerca de 25 clientes e 8 procedimentos', () => {
    const n = (db.prepare('SELECT COUNT(*) AS n FROM clientes').get() as { n: number }).n;
    expect(n).toBeGreaterThanOrEqual(25);
    expect(n).toBeLessThanOrEqual(35);
    expect((db.prepare('SELECT COUNT(*) AS n FROM procedimentos').get() as { n: number }).n).toBe(8);
  });

  it('tem 60 dias de histórico e semanas futuras', () => {
    const r = db.prepare('SELECT MIN(inicio) AS de, MAX(inicio) AS ate, COUNT(*) AS n FROM atendimentos').get() as { de: string; ate: string; n: number };
    expect(paraLocal(Date.parse(r.de)).data <= somarDias(hoje, -55)).toBe(true);
    expect(paraLocal(Date.parse(r.ate)).data >= somarDias(hoje, 14)).toBe(true);
    expect(r.n).toBeGreaterThan(300);
    const passadosMarcados = (db.prepare("SELECT COUNT(*) AS n FROM atendimentos WHERE status = 'marcado' AND fim <= ?").get(new Date(agora - 86400000).toISOString()) as { n: number }).n;
    expect(passadosMarcados).toBe(0);
  });

  it('tem faltas, cancelamentos, pagamentos pendentes e medições absurdas fora do aprendizado', () => {
    const conta = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
    expect(conta("SELECT COUNT(*) AS n FROM atendimentos WHERE status = 'faltou'")).toBeGreaterThan(0);
    expect(conta("SELECT COUNT(*) AS n FROM atendimentos WHERE status = 'cancelado'")).toBeGreaterThan(0);
    expect(conta("SELECT COUNT(*) AS n FROM atendimentos WHERE status = 'finalizado' AND pago_em IS NULL")).toBeGreaterThan(0);
    expect(conta("SELECT COUNT(*) AS n FROM atendimentos WHERE medicao_valida = 0")).toBeGreaterThan(0);
    expect(conta('SELECT COUNT(*) AS n FROM despesas')).toBeGreaterThan(5);
  });

  it('mostra os casos de tempo por cliente', () => {
    const limpeza = id(db, 'procedimentos', 'Limpeza de pele');
    const sobr = id(db, 'procedimentos', 'Sobrancelha');
    const carla = sugestaoDuracao(db, id(db, 'clientes', 'Carla Mendes'), [limpeza]);
    expect(carla).toMatchObject({ minutos: 70, fonte: 'mediana', motivo: 'Carla costuma levar 70 min' });
    expect(sugestaoDuracao(db, id(db, 'clientes', 'Patrícia Andrade'), [limpeza])).toMatchObject({ minutos: 50, fonte: 'salvo' });
    expect(sugestaoDuracao(db, id(db, 'clientes', 'Juliana Rocha'), [sobr])).toMatchObject({ minutos: 15, fonte: 'mais_rapido' });
    expect(sugestaoDuracao(db, id(db, 'clientes', 'Mariana Costa'), [sobr]).fonte).toMatch(/normal|mediana/);
  });

  it('nada da demonstração vai para o Google', () => {
    expect((db.prepare("SELECT COUNT(*) AS n FROM atendimentos WHERE google_sync != 'local' OR google_id IS NOT NULL").get() as { n: number }).n).toBe(0);
    expect((db.prepare("SELECT COUNT(*) AS n FROM eventos_google WHERE origem != 'demo'").get() as { n: number }).n).toBe(0);
  });

  it('sai igual para a mesma data', () => {
    const outra = gerar('2026-12-16', 14 * 60 + 5);
    const a = db.prepare('SELECT inicio, status FROM atendimentos ORDER BY inicio, id').all();
    const b = outra.db.prepare('SELECT inicio, status FROM atendimentos ORDER BY inicio, id').all();
    expect(b).toEqual(a);
  });
});

describe('demonstração: LED Day', () => {
  it('tem muitas sessões curtas e horário estendido', () => {
    const { dia, agora } = gerar('2026-12-16', 15 * 60, 'led');
    expect(dia.especial).toBe('LED Day');
    expect(dia.expediente).toMatchObject({ abre: 8 * 60, fecha: 19 * 60 + 30 });
    const l = lerDia(dia.atendimentos, paraLocal(agora).min);
    expect(dia.atendimentos.length).toBeGreaterThan(30);
    expect(l.atual).not.toBeNull();
    expect(l.finalizados.length).toBeGreaterThan(10);
    expect(l.proxima).not.toBeNull();
  });

  it('usa horário simulado fora do LED Day', () => {
    expect(relogioDemo(deLocal('2026-12-16', 7 * 60), 'led').simulada).toBe(true);
    expect(relogioDemo(deLocal('2026-12-16', 10 * 60), 'led').simulada).toBe(false);
  });
});
