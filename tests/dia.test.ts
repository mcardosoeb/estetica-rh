import { describe, expect, it } from 'vitest';
import { lerDia, textoAtraso, textoResumo, type AtendimentoLeitura } from '@/lib/dia';

const h = (t: string) => { const [a, b = '0'] = t.split(':'); return Number(a) * 60 + Number(b); };
const at = (id: string, cliente: string, ini: string, fim: string, extra: Partial<AtendimentoLeitura> = {}): AtendimentoLeitura =>
  ({ id, cliente, inicio: h(ini), fim: h(fim), status: 'marcado', preco: 10000, ...extra });

describe('leitura do dia', () => {
  const lista = [
    at('a', 'Juliana Rocha', '11', '11:20', { status: 'finalizado', valor: 6000, pago: true }),
    at('b', 'Maria Bertoldi', '13:55', '14:00', { status: 'finalizado', valor: 4000, pago: false, pagamento: 'depois' }),
    at('p', 'Patrícia Andrade', '13:30', '14:20', { status: 'em_atendimento', realInicio: h('13:42') }),
    at('n', 'Ana Paula Silva', '14:20', '14:35'),
    at('l', 'Luana Ferreira', '14:35', '15:15'),
    at('m', 'Mariana Costa', '16', '16:20'),
    at('x', 'Cancelada', '17', '17:30', { status: 'cancelado' }),
  ];

  it('atual, próxima e atraso em cascata', () => {
    const l = lerDia(lista, h('14:12'));
    expect(l.atual?.id).toBe('p');
    expect(l.proxima?.id).toBe('n');
    expect(l.recebido).toBe(6000);
    expect(l.aReceber).toBe(4000);
    expect(l.atraso?.comecouDepois).toBe(12);
    expect(l.atraso?.afetados.map(x => [x.id, x.por])).toEqual([['n', 12], ['l', 12]]);
    expect(textoAtraso(l.atraso)).toBe('Patrícia começou 12 min depois. Ana e Luana podem atrasar uns 12 min.');
    expect(l.total).toBe(6);
  });

  it('resumo curto', () => {
    const l = lerDia(lista, h('14:12'));
    expect(textoResumo(l, 90)).toBe('2 de 6 finalizados, R$\u00a060 recebido, R$\u00a040 a receber, 1h30 livre');
  });

  it('próxima que passou da hora sem iniciar avisa quem vem depois', () => {
    const l = lerDia([at('n', 'Ana Paula', '14:20', '14:35'), at('l', 'Luana', '14:35', '15:15')], h('14:30'));
    expect(l.atual).toBeNull();
    expect(l.atraso?.esperando).toBe(true);
    expect(textoAtraso(l.atraso)).toBe('Ana era às 14h20. Luana pode atrasar uns 10 min.');
  });

  it('marcado que já passou sem iniciar fica como esquecido', () => {
    const l = lerDia([at('v', 'Vera', '9', '9:30'), at('n', 'Ana', '15', '15:30')], h('14:00'));
    expect(l.esquecidos.map(x => x.id)).toEqual(['v']);
    expect(l.proxima?.id).toBe('n');
  });

  it('atraso pequeno não incomoda', () => {
    const l = lerDia([at('p', 'Pat', '13:30', '14:20', { status: 'em_atendimento', realInicio: h('13:32') }), at('n', 'Ana', '14:20', '14:35')], h('14:00'));
    expect(l.atraso).toBeNull();
  });
});
