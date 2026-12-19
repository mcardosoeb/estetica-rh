import { describe, expect, it } from 'vitest';
import { arredondar5, avaliarFim, chaveProcedimentos, duracoesRapidas, medicaoPlausivel, sugerirDuracao } from '@/lib/duracao';

describe('duração sugerida', () => {
  it('1º tempo salvo para a cliente', () => {
    const s = sugerirDuracao({ nomeCliente: 'Patrícia Andrade', tempos: [60], salvo: { minutos: 50, origem: 'manual' }, reais: [65, 70, 70] });
    expect(s).toEqual({ minutos: 50, fonte: 'salvo', motivo: 'Tempo salvo para Patrícia' });
  });

  it('cliente mais rápida: o app lembra e explica', () => {
    const s = sugerirDuracao({ nomeCliente: 'Juliana Rocha', tempos: [20], salvo: { minutos: 15, origem: 'mais_rapido' }, reais: [] });
    expect(s.minutos).toBe(15);
    expect(s.motivo).toBe('Juliana levou 15 min da última vez');
  });

  it('2º mediana dos últimos 5 reais (com 3 ou mais), arredondada para cima', () => {
    const s = sugerirDuracao({ nomeCliente: 'Carla Mendes', tempos: [60], reais: [66, 71, 74, 69, 70, 40] });
    expect(s).toEqual({ minutos: 70, fonte: 'mediana', motivo: 'Carla costuma levar 70 min' });
    const s2 = sugerirDuracao({ nomeCliente: 'Carla Mendes', tempos: [60], reais: [61, 62, 63] });
    expect(s2.minutos).toBe(65);
  });

  it('com menos de 3 reais usa o tempo médio', () => {
    const s = sugerirDuracao({ nomeCliente: 'Ana', tempos: [10], nomeProcedimento: 'LED axila', reais: [12, 14] });
    expect(s).toEqual({ minutos: 10, fonte: 'normal', motivo: 'Tempo médio de LED axila' });
  });

  it('vários procedimentos somam os tempos', () => {
    const s = sugerirDuracao({ tempos: [5, 10], reais: [] });
    expect(s.minutos).toBe(15);
    expect(s.fonte).toBe('soma');
  });

  it('sem cliente não usa salvo nem mediana', () => {
    const s = sugerirDuracao({ nomeCliente: null, tempos: [60], salvo: { minutos: 50, origem: 'manual' }, reais: [70, 70, 70] });
    expect(s.minutos).toBe(60);
  });

  it('chave não depende da ordem', () => {
    expect(chaveProcedimentos(['b', 'a', 'b'])).toBe('a+b');
  });

  it('arredonda para cima de 5 em 5', () => {
    expect(arredondar5(1)).toBe(5);
    expect(arredondar5(11)).toBe(15);
    expect(arredondar5(15)).toBe(15);
    expect(arredondar5(15.04)).toBe(15);
    expect(arredondar5(15.4)).toBe(20);
  });

  it('botões de duração rápida', () => {
    expect(duracoesRapidas(70, 60)).toEqual([55, 60, 65, 70]);
    expect(duracoesRapidas(5, 5)).toEqual([5, 10, 15]);
  });
});

describe('fim do atendimento', () => {
  it('medições absurdas não entram no aprendizado', () => {
    expect(medicaoPlausivel(5, 180)).toBe(false); // 5 min aberto por 3 h
    expect(medicaoPlausivel(60, 1)).toBe(false);
    expect(medicaoPlausivel(60, 75)).toBe(true);
    expect(medicaoPlausivel(5, 4)).toBe(true);
  });

  it('mais rápida que o previsto: lembrar o tempo real', () => {
    const a = avaliarFim({ marcado: 20, sugerido: 20, real: 13, anteriores: [] });
    expect(a).toMatchObject({ valida: true, realArredondado: 15, lembrarMaisRapido: 15, perguntarAtualizar: null });
  });

  it('mais rápida que o tempo salvo também lembra', () => {
    const a = avaliarFim({ marcado: 25, sugerido: 25, real: 16, salvo: { minutos: 25, origem: 'manual' }, anteriores: [] });
    expect(a.lembrarMaisRapido).toBe(20);
  });

  it('no tempo previsto não muda nada', () => {
    const a = avaliarFim({ marcado: 20, sugerido: 20, real: 19, anteriores: [] });
    expect(a.lembrarMaisRapido).toBeNull();
    expect(a.perguntarAtualizar).toBeNull();
  });

  it('marcou com folga a mais: só conta como rápida abaixo do sugerido', () => {
    const a = avaliarFim({ marcado: 30, sugerido: 20, real: 22, anteriores: [] });
    expect(a.lembrarMaisRapido).toBeNull();
  });

  it('demorando mais que o salvo 3 vezes: pergunta, nunca muda sozinho', () => {
    const a = avaliarFim({ marcado: 50, sugerido: 50, real: 66, salvo: { minutos: 50, origem: 'manual' }, anteriores: [65, 70] });
    expect(a.perguntarAtualizar).toBe(70);
    expect(a.lembrarMaisRapido).toBeNull();
  });

  it('medição inválida não sugere nada', () => {
    const a = avaliarFim({ marcado: 5, sugerido: 5, real: 180, anteriores: [] });
    expect(a).toMatchObject({ valida: false, lembrarMaisRapido: null, perguntarAtualizar: null });
  });
});
