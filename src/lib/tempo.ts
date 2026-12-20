/**
 * Datas e horas no fuso da clínica (America/Sao_Paulo), qualquer que seja o fuso do servidor.
 * No banco tudo fica em UTC (ISO). Nas regras de agenda usamos "data local" (AAAA-MM-DD)
 * e "minutos desde a meia-noite local".
 */
import { TZDate } from '@date-fns/tz';
import { APP } from './config';

export type DataLocal = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function montarData(ano: number, mes: number, dia: number): DataLocal {
  return `${ano}-${pad(mes)}-${pad(dia)}`;
}

export function partesData(data: DataLocal): [number, number, number] {
  const [a, m, d] = data.split('-').map(Number);
  return [a, m, d];
}

export function dataValida(data: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const [a, m, d] = partesData(data);
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Instante (ms) -> data local e minutos desde a meia-noite local (com fração de minuto). */
export function paraLocal(ms: number): { data: DataLocal; min: number } {
  const z = new TZDate(ms, APP.fuso);
  return {
    data: montarData(z.getFullYear(), z.getMonth() + 1, z.getDate()),
    min: z.getHours() * 60 + z.getMinutes() + z.getSeconds() / 60,
  };
}

/** Data local + minutos desde a meia-noite -> instante (ms). Aceita minutos >= 1440 (dia seguinte). */
export function deLocal(data: DataLocal, min: number): number {
  const extraDias = Math.floor(min / 1440);
  const base = extraDias ? somarDias(data, extraDias) : data;
  const resto = min - extraDias * 1440;
  const [a, m, d] = partesData(base);
  const h = Math.floor(resto / 60);
  const mm = Math.round(resto - h * 60);
  return new TZDate(a, m - 1, d, h, mm, APP.fuso).getTime();
}

export const isoDe = (ms: number) => new Date(ms).toISOString();
export const msDe = (iso: string) => Date.parse(iso);

export function hojeLocal(agoraMs: number): DataLocal {
  return paraLocal(agoraMs).data;
}

export function somarDias(data: DataLocal, n: number): DataLocal {
  const [a, m, d] = partesData(data);
  const t = new Date(Date.UTC(a, m - 1, d + n));
  return montarData(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** 0 = domingo ... 6 = sábado */
export function diaSemana(data: DataLocal): number {
  const [a, m, d] = partesData(data);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

/** Quantos dias de `a` até `b` (b - a). */
export function diasEntre(a: DataLocal, b: DataLocal): number {
  const [a1, m1, d1] = partesData(a);
  const [a2, m2, d2] = partesData(b);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

/** Segunda-feira da semana da data. */
export function inicioSemana(data: DataLocal): DataLocal {
  const ds = diaSemana(data);
  return somarDias(data, ds === 0 ? -6 : 1 - ds);
}

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DIAS_FRASE = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "Terça, 16 de dezembro" */
export function nomeDoDia(data: DataLocal): string {
  const [, m, d] = partesData(data);
  return `${DIAS[diaSemana(data)]}, ${d} de ${MESES[m - 1]}`;
}

/** "16 de dezembro" */
export function diaEMes(data: DataLocal): string {
  const [, m, d] = partesData(data);
  return `${d} de ${MESES[m - 1]}`;
}

export function nomeDoMes(mes: number): string {
  return MESES[mes - 1];
}

/** 2 -> "Terça" */
export function nomeDaSemana(ds: number): string {
  return DIAS[ds];
}

/** 2 -> "terça" */
export function fraseDaSemana(ds: number): string {
  return DIAS_FRASE[ds];
}

/** "Hoje", "Amanhã", "Qui 18" */
export function rotuloDia(data: DataLocal, hoje: DataLocal): string {
  const n = diasEntre(hoje, data);
  if (n === 0) return 'Hoje';
  if (n === 1) return 'Amanhã';
  if (n === -1) return 'Ontem';
  const [, , d] = partesData(data);
  return `${DIAS_CURTOS[diaSemana(data)]} ${d}`;
}

export function diaCurto(data: DataLocal): string {
  return DIAS_CURTOS[diaSemana(data)];
}

/** Como ela falaria numa mensagem: "hoje", "amanhã", "quinta", "quinta, dia 25". */
export function fraseDia(data: DataLocal, hoje: DataLocal): string {
  const n = diasEntre(hoje, data);
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  const nome = DIAS_FRASE[diaSemana(data)];
  if (n > 1 && n < 7) return nome;
  const [, , d] = partesData(data);
  return `${nome}, dia ${d}`;
}

/** 870 -> "14h30", 840 -> "14h", 545 -> "9h05" */
export function hh(min: number): string {
  const total = Math.floor(min + 1e-6);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h${pad(m)}`;
}

/** 45 -> "45 min", 60 -> "1h", 90 -> "1h30" */
export function duracaoTexto(min: number): string {
  const total = Math.round(min);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h${pad(m)}`;
}

/** Sempre em minutos: "70 min" (usado para durações de atendimento). */
export function minutosTexto(min: number): string {
  return `${Math.round(min)} min`;
}

/** "16/12" */
export function dataCurta(data: DataLocal): string {
  const [, m, d] = partesData(data);
  return `${pad(d)}/${pad(m)}`;
}

/** "16/12/2026" */
export function dataCompleta(data: DataLocal): string {
  const [a, m, d] = partesData(data);
  return `${pad(d)}/${pad(m)}/${a}`;
}

/** Minutos desde a meia-noite local de um instante ISO, relativos a uma data (pode passar de 1440). */
export function minutosNoDia(iso: string, data: DataLocal): number {
  const local = paraLocal(msDe(iso));
  return Math.round(diasEntre(data, local.data) * 1440 + local.min);
}

/** Mesmo dia no mês ao lado (31 de janeiro + 1 mês = 28 de fevereiro). */
export function somarMeses(data: string, n: number): string {
  const [a, m, d] = partesData(data);
  const total = a * 12 + (m - 1) + n;
  const ano = Math.floor(total / 12), mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}
