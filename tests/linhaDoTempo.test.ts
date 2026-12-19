import { describe, expect, it } from 'vitest';
import { montarLinha, type ItemLinha } from '@/lib/linhaDoTempo';

const h = (t: string) => { const [a, b = '0'] = t.split(':'); return Number(a) * 60 + Number(b); };
const item = (id: string, ini: string, fim: string, tipo: ItemLinha['tipo'] = 'atendimento'): ItemLinha => ({ id, tipo, inicio: h(ini), fim: h(fim) });
const base = { px: 2, minH: 52, livreMinH: 50, almocoH: 34, passadoH: 18 };

describe('linha do tempo', () => {
  it('atendimento de 5 min tem altura de toque e fica ao lado de um de 30 que se sobrepõe', () => {
    const L = montarLinha({ ...base, itens: [item('a', '13:30', '14:20'), item('b', '13:55', '14:00')], de: h('9'), ate: h('18'), agora: h('14:12'), livres: [] });
    const grupo = L.segmentos.find(s => s.tipo === 'grupo' && s.itens.length === 2);
    expect(grupo).toBeTruthy();
    if (grupo && grupo.tipo === 'grupo') {
      const b = grupo.itens.find(p => p.item.id === 'b')!;
      expect(b.altura).toBeGreaterThanOrEqual(52);
      expect(b.cols).toBe(2);
    }
  });

  it('espaços livres futuros viram botão; passados encolhem', () => {
    const L = montarLinha({ ...base, itens: [item('a', '10', '11'), item('b', '15', '16')], de: h('9'), ate: h('18'), agora: h('14'), livres: [[h('14:05'), h('15')], [h('16'), h('18')]] });
    const vazios = L.segmentos.filter(s => s.tipo === 'vazio');
    const passado = vazios.find(s => s.tipo === 'vazio' && s.inicio === h('9'));
    expect(passado?.h).toBeLessThanOrEqual(18);
    const livre = vazios.find(s => s.tipo === 'vazio' && s.inicio === h('14'));
    expect(livre && livre.tipo === 'vazio' && livre.livre).toEqual([h('14:05'), h('15')]);
    expect(L.agoraY).not.toBeNull();
  });

  it('a linha do agora fica entre os itens certos', () => {
    const L = montarLinha({ ...base, itens: [item('a', '13', '14'), item('b', '15', '16')], de: h('9'), ate: h('18'), agora: h('14:30'), livres: [[h('14:35'), h('15')]] });
    expect(L.yDe(h('14'))).toBeLessThan(L.agoraY!);
    expect(L.agoraY!).toBeLessThan(L.yDe(h('15')));
  });
});
