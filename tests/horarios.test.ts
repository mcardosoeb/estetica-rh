import { describe, expect, it } from 'vitest';
import { candidatos, livresDoDia, mesclar, minutoMinimoHoje, subtrair, sugerirTres, textoCopiar, textoCopiarDias, todosInicios, conflitos } from '@/lib/horarios';

const h = (t: string) => { const [a, b = '0'] = t.split(':'); return Number(a) * 60 + Number(b); };
const expediente = { abre: h('9'), fecha: h('18'), almoco: [h('12'), h('13')] as [number, number] };

describe('livres do dia', () => {
  it('tira almoço, atendimentos e compromissos do expediente', () => {
    const livres = livresDoDia({ expediente, atendimentos: [[h('9'), h('10')], [h('14'), h('15')]], bloqueios: [[h('16:30'), h('17:15')]], intervaloEntre: 0, menor: 5 });
    expect(livres).toEqual([[h('10'), h('12')], [h('13'), h('14')], [h('15'), h('16:30')], [h('17:15'), h('18')]]);
  });

  it('respeita o intervalo entre atendimentos', () => {
    const livres = livresDoDia({ expediente, atendimentos: [[h('10'), h('11')]], bloqueios: [], intervaloEntre: 10, menor: 5 });
    expect(livres[0]).toEqual([h('9'), h('9:50')]);
    expect(livres[1]).toEqual([h('11:10'), h('12')]);
  });

  it('não oferece espaço menor que o procedimento mais curto', () => {
    const livres = livresDoDia({ expediente, atendimentos: [[h('9'), h('9:57')], [h('10'), h('12')]], bloqueios: [], intervaloEntre: 0, menor: 5 });
    expect(livres.find(([s]) => s === h('9:57'))).toBeUndefined();
  });

  it('hoje começa a partir de agora', () => {
    const livres = livresDoDia({ expediente, atendimentos: [], bloqueios: [], intervaloEntre: 0, menor: 5, aPartirDe: minutoMinimoHoje(h('14:12')) });
    expect(livres).toEqual([[h('14:20'), h('18')]]);
  });

  it('dia de folga não tem horário', () => {
    expect(livresDoDia({ expediente: null, atendimentos: [], bloqueios: [], intervaloEntre: 0, menor: 5 })).toEqual([]);
  });

  it('mesclar e subtrair', () => {
    expect(mesclar([[10, 20], [15, 30], [40, 50], [30, 35]])).toEqual([[10, 35], [40, 50]]);
    expect(subtrair([[0, 100]], [[10, 20], [50, 60], [90, 120]])).toEqual([[0, 10], [20, 50], [60, 90]]);
  });
});

describe('sugestões de horário', () => {
  it('prefere encaixes justos e evita sobras inúteis', () => {
    // espaço de 13h30 às 15h (90 min) para 70 min: 13h30 encosta no começo, 13h50 encosta no fim
    const c = candidatos([[h('13:30'), h('15')]], 70, 5);
    const melhor = [...c].sort((a, b) => b.pontos - a.pontos)[0];
    expect([h('13:30'), h('13:50')]).toContain(melhor.inicio);
    // começar 13h33 não existe (de 5 em 5) e 13h35 deixa 5 min antes: não deve ganhar de 13h30
    const c1335 = c.find(x => x.inicio === h('13:35'))!;
    expect(c1335.pontos).toBeLessThan(melhor.pontos);
  });

  it('pune deixar sobra menor que o procedimento mais curto', () => {
    const c = candidatos([[h('9'), h('10:20')]], 70, 15);
    const as910 = c.find(x => x.inicio === h('9:05'))!; // sobra 5 antes (<15) e 5 depois (<15)
    expect(as910.pontos).toBeLessThan(0);
  });

  it('três sugestões espalhadas pelo dia', () => {
    const livres: [number, number][] = [[h('9'), h('10:20')], [h('11'), h('11:20')], [h('13:30'), h('15')], [h('15:30'), h('16:40')], [h('16:50'), h('18')]];
    const tres = sugerirTres(livres, 70, 5);
    expect(tres).toHaveLength(3);
    expect(tres[0]).toBe(h('9'));
    for (let i = 1; i < tres.length; i++) expect(tres[i] - tres[i - 1]).toBeGreaterThanOrEqual(30);
  });

  it('sem espaço suficiente, nenhuma sugestão', () => {
    expect(sugerirTres([[h('9'), h('9:30')]], 60, 5)).toEqual([]);
  });

  it('outros horários de 15 em 15, com início e fim encostados', () => {
    const r = todosInicios([[h('9'), h('10:20')]], 70);
    expect(r[0].inicios).toEqual([h('9'), h('9:10')]);
    const r2 = todosInicios([[h('13:30'), h('15')]], 30);
    expect(r2[0].inicios).toEqual([h('13:30'), h('13:45'), h('14'), h('14:15'), h('14:30')]);
  });

  it('texto para copiar no WhatsApp', () => {
    expect(textoCopiar('quinta', [h('14'), h('15:30'), h('17')])).toBe('Tenho quinta às 14h, 15h30 ou 17h. Qual fica melhor?');
    expect(textoCopiar('amanhã', [h('9:05')])).toBe('Tenho amanhã às 9h05. Pode ser?');
    expect(textoCopiar('hoje', [])).toBe('');
    expect(textoCopiarDias([{ frase: 'segunda', inicio: h('13:10') }, { frase: 'terça', inicio: h('16:25') }, { frase: 'quarta', inicio: h('9') }]))
      .toBe('Tenho segunda às 13h10, terça às 16h25 ou quarta às 9h. Qual fica melhor?');
    expect(textoCopiarDias([{ frase: 'amanhã', inicio: h('10') }])).toBe('Tenho amanhã às 10h. Pode ser?');
    expect(textoCopiarDias([])).toBe('');
  });

  it('conflitos avisam quem bate no horário', () => {
    const itens = [{ id: 'a', inicio: h('14'), fim: h('15') }, { id: 'b', inicio: h('15'), fim: h('15:30') }];
    expect(conflitos(itens, h('14:30'), h('15:10')).map(x => x.id)).toEqual(['a', 'b']);
    expect(conflitos(itens, h('15:30'), h('16'))).toEqual([]);
  });
});
