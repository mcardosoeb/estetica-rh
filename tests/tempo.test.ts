import { describe, expect, it } from 'vitest';
import { deLocal, diaSemana, diasEntre, duracaoTexto, fraseDia, hh, inicioSemana, minutosNoDia, nomeDoDia, paraLocal, rotuloDia, somarDias, dataValida } from '@/lib/tempo';

describe('fuso de São Paulo com servidor em UTC', () => {
  it('converte horário local em instante UTC', () => {
    // 14h em São Paulo (UTC-3) = 17h UTC
    expect(new Date(deLocal('2026-12-16', 14 * 60)).toISOString()).toBe('2026-12-16T17:00:00.000Z');
  });

  it('atendimento às 22h30 local fica no dia certo, mesmo já sendo outro dia em UTC', () => {
    const ms = deLocal('2026-12-16', 22 * 60 + 30);
    expect(new Date(ms).toISOString()).toBe('2026-12-17T01:30:00.000Z');
    expect(paraLocal(ms)).toEqual({ data: '2026-12-16', min: 22 * 60 + 30 });
  });

  it('minutos no dia a partir do ISO', () => {
    expect(minutosNoDia('2026-12-16T12:05:00.000Z', '2026-12-16')).toBe(9 * 60 + 5);
    expect(minutosNoDia('2026-12-17T02:00:00.000Z', '2026-12-16')).toBe(23 * 60);
  });

  it('meia-noite local', () => {
    const ms = deLocal('2026-12-17', 0);
    expect(new Date(ms).toISOString()).toBe('2026-12-17T03:00:00.000Z');
    expect(paraLocal(ms - 1000).data).toBe('2026-12-16');
  });

  it('datas antigas com horário de verão continuam corretas', () => {
    // 15/01/2019: São Paulo estava em horário de verão (UTC-2)
    expect(new Date(deLocal('2019-01-15', 14 * 60)).toISOString()).toBe('2019-01-15T16:00:00.000Z');
  });

  it('aceita minutos depois da meia-noite', () => {
    expect(new Date(deLocal('2026-12-16', 24 * 60 + 30)).toISOString()).toBe('2026-12-17T03:30:00.000Z');
  });
});

describe('datas', () => {
  it('soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('dia da semana e semana começando na segunda', () => {
    expect(diaSemana('2026-12-16')).toBe(3);
    expect(inicioSemana('2026-12-16')).toBe('2026-12-14');
    expect(inicioSemana('2026-12-20')).toBe('2026-12-14');
    expect(diasEntre('2026-12-14', '2026-12-20')).toBe(6);
  });
  it('validação', () => {
    expect(dataValida('2026-02-30')).toBe(false);
    expect(dataValida('2026-12-16')).toBe(true);
    expect(dataValida('16/12/2026')).toBe(false);
  });
});

describe('textos de data e hora', () => {
  it('hora curta', () => {
    expect(hh(14 * 60)).toBe('14h');
    expect(hh(14 * 60 + 30)).toBe('14h30');
    expect(hh(9 * 60 + 5)).toBe('9h05');
    expect(hh(14 * 60 + 12.7)).toBe('14h12');
  });
  it('duração', () => {
    expect(duracaoTexto(45)).toBe('45 min');
    expect(duracaoTexto(60)).toBe('1h');
    expect(duracaoTexto(90)).toBe('1h30');
  });
  it('nomes de dia', () => {
    expect(nomeDoDia('2026-12-16')).toBe('Quarta, 16 de dezembro');
    expect(rotuloDia('2026-12-17', '2026-12-16')).toBe('Amanhã');
    expect(rotuloDia('2026-12-18', '2026-12-16')).toBe('Sex 18');
    expect(fraseDia('2026-12-16', '2026-12-16')).toBe('hoje');
    expect(fraseDia('2026-12-18', '2026-12-16')).toBe('sexta');
    expect(fraseDia('2026-12-24', '2026-12-16')).toBe('quinta, dia 24');
    expect(fraseDia('2026-12-15', '2026-12-16')).toBe('ontem');
    expect(fraseDia('2026-12-12', '2026-12-16')).toBe('sábado, dia 12');
  });
});
