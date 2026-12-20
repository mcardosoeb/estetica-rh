import { describe, expect, it } from 'vitest';
import { faixaDeHoras, lado } from '@/lib/grade';

describe('grade da semana', () => {
  it('põe lado a lado só o que se sobrepõe', () => {
    const r = lado([
      { id: 'a', inicio: 540, fim: 600 },
      { id: 'b', inicio: 570, fim: 630 },
      { id: 'c', inicio: 600, fim: 660 },
      { id: 'd', inicio: 700, fim: 720 },
    ]);
    const por = Object.fromEntries(r.map(x => [x.item.id, [x.col, x.cols]]));
    expect(por).toEqual({ a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
  });

  it('a faixa cobre o expediente e o que está fora dele, em horas cheias', () => {
    expect(faixaDeHoras([
      { expediente: { abre: 540, fecha: 1080 }, itens: [{ inicio: 420, fim: 520 }] },
      { expediente: null, itens: [{ inicio: 1110, fim: 1290 }] },
    ])).toEqual([420, 1320]);
    expect(faixaDeHoras([{ expediente: null, itens: [] }])).toEqual([480, 1140]);
  });
});
