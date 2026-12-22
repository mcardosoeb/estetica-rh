/**
 * Dados fictícios da demonstração, sempre relativos a "hoje":
 * ~60 clientes (metade só aparece no LED Day), 8 procedimentos, 60 dias de histórico, as próximas semanas e um dia de hoje
 * com atendimento encerrado, um em andamento, a próxima, espaços livres e compromissos.
 * Inclui os casos do diferencial: cliente que sempre leva mais tempo, cliente mais rápida
 * (o app lembrou), tempo salvo à mão e um LED Day.
 * Nada aqui toca no Google: os compromissos da demonstração são falsos e ficam só neste banco.
 */
import { chaveProcedimentos } from '@/lib/duracao';
import { EXPEDIENTE_PADRAO } from '@/lib/config';
import { deLocal, diaSemana, isoDe, paraLocal, somarDias, type DataLocal } from '@/lib/tempo';
import { semAcento } from '@/lib/texto';
import { gravarConfig, preencherCategorias, type Banco } from '../banco';
import { gerarEvolucaoDemo } from './evolucao';

export type TipoDemo = 'comum' | 'led';

/* gerador pseudoaleatório com semente: a demonstração sai igual para a mesma data */
function prng(semente: number) {
  let s = semente >>> 0;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    r,
    int: (a: number, b: number) => a + Math.floor(r() * (b - a + 1)),
    pick: <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)],
    chance: (p: number) => r() < p,
    hex: () => Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(r() * 16)]).join(''),
  };
}
type R = ReturnType<typeof prng>;

const PROCS = [
  { k: 'buco', nome: 'LED buço', preco: 4000, tempo: 5 },
  { k: 'axila', nome: 'LED axila', preco: 7000, tempo: 10 },
  { k: 'virilha', nome: 'LED virilha', preco: 11000, tempo: 15 },
  { k: 'pernas', nome: 'LED pernas', preco: 22000, tempo: 35 },
  { k: 'limpeza', nome: 'Limpeza de pele', preco: 18000, tempo: 60 },
  { k: 'pisom', nome: 'Laser PISOM', preco: 35000, tempo: 40 },
  { k: 'sobr', nome: 'Sobrancelha', preco: 6000, tempo: 20 },
  { k: 'peeling', nome: 'Peeling', preco: 15000, tempo: 40 },
] as const;
type K = (typeof PROCS)[number]['k'];

interface Perfil {
  k: string;
  nome: string;
  usual: K[];
  /** visitas a cada N dias (aprox.) */
  cada: number;
  /** quanto tempo leva em relação ao normal */
  ritmo: number;
  tel?: boolean;
  obs?: string;
  led?: boolean;
}

const CLIENTES: Perfil[] = [
  { k: 'carla', nome: 'Carla Mendes', usual: ['limpeza'], cada: 16, ritmo: 1.17, tel: true, obs: 'Prefere horário depois do almoço.' },
  { k: 'ana', nome: 'Ana Paula Silva', usual: ['buco', 'axila'], cada: 21, ritmo: 0.9, tel: true },
  { k: 'patricia', nome: 'Patrícia Andrade', usual: ['limpeza'], cada: 24, ritmo: 0.85, tel: true },
  { k: 'juliana', nome: 'Juliana Rocha', usual: ['sobr'], cada: 18, ritmo: 0.75, tel: true },
  { k: 'mariana', nome: 'Mariana Costa', usual: ['sobr'], cada: 20, ritmo: 1, tel: true },
  { k: 'gabriela', nome: 'Gabriela Zanella', usual: ['virilha', 'axila'], cada: 28, ritmo: 1, tel: true },
  { k: 'camila', nome: 'Camila Schmitt', usual: ['peeling'], cada: 21, ritmo: 1.05 },
  { k: 'luana', nome: 'Luana Ferreira', usual: ['pisom'], cada: 30, ritmo: 1, tel: true },
  { k: 'roberta', nome: 'Roberta Gomes', usual: ['axila'], cada: 26, ritmo: 1, tel: true },
  { k: 'leticia', nome: 'Letícia Fontana', usual: ['pernas'], cada: 30, ritmo: 1.05 },
  { k: 'fernanda', nome: 'Fernanda Lima', usual: ['pisom'], cada: 28, ritmo: 0.95, tel: true, obs: 'Avisar um dia antes.' },
  { k: 'bruna', nome: 'Bruna Kessler', usual: ['axila'], cada: 27, ritmo: 1 },
  { k: 'eduarda', nome: 'Eduarda Moraes', usual: ['buco'], cada: 25, ritmo: 1, tel: true },
  { k: 'vanessa', nome: 'Vanessa Holz', usual: ['limpeza'], cada: 30, ritmo: 1.1, tel: true },
  { k: 'tatiane', nome: 'Tatiane Bortolini', usual: ['virilha'], cada: 29, ritmo: 1 },
  { k: 'renata', nome: 'Renata Weber', usual: ['peeling'], cada: 24, ritmo: 1, tel: true },
  { k: 'debora', nome: 'Débora Pagliarini', usual: ['pernas'], cada: 31, ritmo: 0.95 },
  { k: 'simone', nome: 'Simone Bergamo', usual: ['sobr'], cada: 22, ritmo: 1, tel: true, obs: 'Vem com a filha às vezes.' },
  { k: 'aline', nome: 'Aline Krüger', usual: ['axila', 'virilha'], cada: 30, ritmo: 1 },
  { k: 'priscila', nome: 'Priscila Dalla Costa', usual: ['limpeza'], cada: 35, ritmo: 1, tel: true },
  { k: 'jessica', nome: 'Jéssica Ribeiro', usual: ['buco'], cada: 26, ritmo: 1 },
  { k: 'daniela', nome: 'Daniela Toledo', usual: ['pisom'], cada: 33, ritmo: 1.05, tel: true },
  { k: 'katia', nome: 'Kátia Martins', usual: ['peeling'], cada: 30, ritmo: 1 },
  { k: 'natalia', nome: 'Natália Becker', usual: ['pernas'], cada: 32, ritmo: 1, tel: true },
  { k: 'sabrina', nome: 'Sabrina Lopes', usual: ['axila'], cada: 28, ritmo: 1 },
  { k: 'maria', nome: 'Maria Bertoldi', usual: ['buco'], cada: 30, ritmo: 1, tel: true },
  // clientes que quase só aparecem no LED Day
  { k: 'helena', nome: 'Helena Vogt', usual: ['axila'], cada: 99, ritmo: 1, led: true },
  { k: 'isabela', nome: 'Isabela Rech', usual: ['buco'], cada: 99, ritmo: 1, led: true },
  { k: 'lara', nome: 'Lara Stein', usual: ['virilha'], cada: 99, ritmo: 1, led: true },
  { k: 'bianca', nome: 'Bianca Fritsch', usual: ['axila', 'buco'], cada: 99, ritmo: 1, led: true },
  { k: 'talita', nome: 'Talita Meurer', usual: ['pernas'], cada: 99, ritmo: 1, led: true },
  { k: 'elaine', nome: 'Elaine Sartori', usual: ['buco'], cada: 99, ritmo: 1, led: true },
  { k: 'amanda', nome: 'Amanda Kunz', usual: ['axila'], cada: 99, ritmo: 1, led: true },
  { k: 'beatriz', nome: 'Beatriz Fiorentin', usual: ['buco'], cada: 99, ritmo: 1, led: true },
  { k: 'carolina', nome: 'Carolina Wolff', usual: ['virilha', 'axila'], cada: 99, ritmo: 1, led: true },
  { k: 'diana', nome: 'Diana Petry', usual: ['axila', 'buco'], cada: 99, ritmo: 1, led: true },
  { k: 'emanuele', nome: 'Emanuele Zago', usual: ['buco'], cada: 99, ritmo: 1, led: true },
  { k: 'franciele', nome: 'Franciele Lunkes', usual: ['pernas'], cada: 99, ritmo: 1, led: true },
  { k: 'giovana', nome: 'Giovana Rossetto', usual: ['axila'], cada: 99, ritmo: 1, led: true },
  { k: 'heloisa', nome: 'Heloísa Brandt', usual: ['virilha'], cada: 99, ritmo: 1, led: true },
  { k: 'ingrid', nome: 'Ingrid Schuster', usual: ['buco', 'axila'], cada: 99, ritmo: 1, led: true },
  { k: 'jaqueline', nome: 'Jaqueline Dalmolin', usual: ['axila'], cada: 99, ritmo: 1, led: true },
  { k: 'karen', nome: 'Karen Hoffmann', usual: ['virilha', 'axila'], cada: 99, ritmo: 1, led: true },
  { k: 'larissa', nome: 'Larissa Pertile', usual: ['axila', 'buco'], cada: 99, ritmo: 1, led: true },
  { k: 'michele', nome: 'Michele Konzen', usual: ['pernas'], cada: 99, ritmo: 1, led: true },
  { k: 'nicole', nome: 'Nicole Bressan', usual: ['buco'], cada: 99, ritmo: 1, led: true },
  { k: 'paula', nome: 'Paula Reichert', usual: ['axila'], cada: 99, ritmo: 1, led: true },
  { k: 'raquel', nome: 'Raquel Toniazzo', usual: ['virilha'], cada: 99, ritmo: 1, led: true },
  { k: 'silvana', nome: 'Silvana Grando', usual: ['buco'], cada: 99, ritmo: 1, led: true },
  { k: 'thais', nome: 'Thaís Kremer', usual: ['axila', 'buco'], cada: 99, ritmo: 1, led: true },
  { k: 'valeria', nome: 'Valéria Lermen', usual: ['axila'], cada: 99, ritmo: 1, led: true },
  { k: 'viviane', nome: 'Viviane Tessaro', usual: ['virilha', 'axila'], cada: 99, ritmo: 1, led: true },
  { k: 'andressa', nome: 'Andressa Klein', usual: ['axila'], cada: 99, ritmo: 1, led: true },
  { k: 'cristiane', nome: 'Cristiane Dallagnol', usual: ['buco', 'axila'], cada: 99, ritmo: 1, led: true },
  { k: 'luciana', nome: 'Luciana Hammes', usual: ['axila'], cada: 99, ritmo: 1, led: true },
  { k: 'monique', nome: 'Monique Baldissera', usual: ['virilha'], cada: 99, ritmo: 1, led: true },
  { k: 'sandra', nome: 'Sandra Welter', usual: ['buco'], cada: 99, ritmo: 1, led: true },
  { k: 'tania', nome: 'Tânia Lorenzon', usual: ['axila', 'buco'], cada: 99, ritmo: 1, led: true },
];

/** Ela faz Medicina: aulas fixas toda semana (repetem no Google) e compromissos soltos da faculdade. */
const AULAS: { dia: number; inicio: number; dur: number; titulo: string; quinzenal?: boolean }[] = [
  { dia: 1, inicio: 7 * 60, dur: 100, titulo: 'Aula de Anatomia' },
  { dia: 2, inicio: 18 * 60 + 30, dur: 180, titulo: 'Aula de Fisiologia' },
  { dia: 3, inicio: 7 * 60, dur: 100, titulo: 'Aula de Anatomia' },
  { dia: 4, inicio: 14 * 60, dur: 120, titulo: 'Prática no laboratório' },
  { dia: 6, inicio: 14 * 60, dur: 240, titulo: 'Plantão no hospital', quinzenal: true },
];
const COMPROMISSOS = ['Prova de Bioquímica', 'Grupo de estudos', 'Seminário de Patologia', 'Reunião da liga acadêmica', 'Monitoria de Histologia', 'Dentista'];

interface Ctx {
  db: Banco;
  r: R;
  hoje: DataLocal;
  agoraMin: number;
  agoraMs: number;
  procId: Record<K, string>;
  cliId: Record<string, string>;
  ocupado: Map<DataLocal, [number, number][]>;
}

function proc(k: K) { return PROCS.find(p => p.k === k)!; }

function livre(ctx: Ctx, data: DataLocal, s: number, e: number): boolean {
  return !(ctx.ocupado.get(data) ?? []).some(([a, b]) => a < e && b > s);
}

function ocupar(ctx: Ctx, data: DataLocal, s: number, e: number) {
  const l = ctx.ocupado.get(data) ?? [];
  l.push([s, e]);
  ctx.ocupado.set(data, l);
}

interface NovoAt {
  data: DataLocal;
  cliente: string;
  procs: K[];
  inicio: number;
  duracao: number;
  status: 'marcado' | 'em_atendimento' | 'finalizado' | 'faltou' | 'cancelado';
  realInicio?: number | null;
  realFim?: number | null;
  valida?: boolean | null;
  pagamento?: 'pix' | 'dinheiro' | 'cartao' | 'depois' | null;
  pagoEmMs?: number | null;
  valor?: number | null;
  sugerida?: number;
}

function inserir(ctx: Ctx, a: NovoAt): string {
  const id = ctx.r.hex();
  const ps = a.procs.map(proc);
  const preco = ps.reduce((t, p) => t + p.preco, 0);
  const ini = deLocal(a.data, a.inicio);
  const fim = deLocal(a.data, a.inicio + a.duracao);
  // marcação feita alguns dias antes (nunca depois de "agora")
  const criado = Math.min(ini - ctx.r.int(1, 12) * 86400000 - ctx.r.int(0, 600) * 60000, ctx.agoraMs - 3600000);
  ctx.db.prepare(`INSERT INTO atendimentos (id, cliente_id, chave, inicio, fim, status, real_inicio, real_fim, medicao_valida, preco, valor, pagamento, pago_em, duracao_sugerida, google_sync, criado_em, atualizado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'local', ?, ?)`).run(
    id, ctx.cliId[a.cliente], chaveProcedimentos(a.procs.map(k => ctx.procId[k])), isoDe(ini), isoDe(fim), a.status,
    a.realInicio != null ? isoDe(deLocal(a.data, a.realInicio)) : null,
    a.realFim != null ? isoDe(deLocal(a.data, a.realFim)) : null,
    a.valida == null ? null : a.valida ? 1 : 0,
    preco, a.status === 'finalizado' ? (a.valor ?? preco) : null, a.status === 'finalizado' ? a.pagamento ?? 'pix' : null,
    a.pagoEmMs ? isoDe(a.pagoEmMs) : null, a.sugerida ?? a.duracao, isoDe(criado), isoDe(criado),
  );
  ps.forEach((p, i) => ctx.db.prepare('INSERT INTO atendimento_procedimentos (atendimento_id, procedimento_id, ordem, preco, tempo) VALUES (?, ?, ?, ?, ?)')
    .run(id, ctx.procId[p.k], i, p.preco, p.tempo));
  if (a.status !== 'cancelado' && a.status !== 'faltou') ocupar(ctx, a.data, a.inicio, a.inicio + a.duracao);
  return id;
}

function compromisso(ctx: Ctx, data: DataLocal, inicio: number, duracao: number, titulo: string, recorrente = false) {
  ctx.db.prepare(`INSERT INTO eventos_google (google_id, etag, titulo, inicio, fim, dia_inteiro, livre, recorrente, origem, atualizado)
    VALUES (?, NULL, ?, ?, ?, 0, 0, ?, 'demo', ?)`).run(`demo${ctx.r.hex().slice(0, 20)}`, titulo, isoDe(deLocal(data, inicio)), isoDe(deLocal(data, inicio + duracao)), recorrente ? 1 : 0, isoDe(ctx.agoraMs));
  ocupar(ctx, data, inicio, inicio + duracao);
}

/** As aulas fixas da semana, sem passar por cima do que já está no dia. */
function aulasDoDia(ctx: Ctx, data: DataLocal) {
  const semana = Math.floor(Date.parse(`${data}T12:00:00Z`) / (7 * 86400000));
  for (const a of AULAS) {
    if (diaSemana(data) !== a.dia || (a.quinzenal && semana % 2 === 1)) continue;
    const fim = a.inicio + a.dur;
    if ((ctx.ocupado.get(data) ?? []).some(([s, e]) => s < fim && e > a.inicio)) continue;
    compromisso(ctx, data, a.inicio, a.dur, a.titulo, true);
  }
}

function pagamentoAleatorio(r: R): 'pix' | 'dinheiro' | 'cartao' | 'depois' {
  const x = r.r();
  return x < 0.6 ? 'pix' : x < 0.85 ? 'cartao' : x < 0.96 ? 'dinheiro' : 'depois';
}

const arred5 = (x: number) => Math.max(5, Math.round(x / 5) * 5);

/** Duração que o app teria sugerido para essa cliente (aproximação do histórico). */
function duracaoPrevista(p: Perfil, procs: K[]): number {
  if (p.k === 'carla' && procs.join() === 'limpeza') return 70;
  if (p.k === 'patricia' && procs.join() === 'limpeza') return 50;
  if (p.k === 'juliana' && procs.join() === 'sobr') return 15;
  return procs.reduce((t, k) => t + proc(k).tempo, 0);
}

/** Atendimento passado com tempos reais, pagamento e, às vezes, falta ou cancelamento. */
function passado(ctx: Ctx, data: DataLocal, p: Perfil, procs: K[], inicio: number, duracao: number, forcarFinalizado = false) {
  const { r } = ctx;
  const x = r.r();
  if (!forcarFinalizado && x < 0.035) return inserir(ctx, { data, cliente: p.k, procs, inicio, duracao, status: 'faltou' });
  if (!forcarFinalizado && x < 0.07) return inserir(ctx, { data, cliente: p.k, procs, inicio, duracao, status: 'cancelado' });
  const atraso = r.chance(0.7) ? r.int(0, 4) : r.int(5, 12);
  const normal = procs.reduce((t, k) => t + proc(k).tempo, 0);
  // limpeza de pele costuma passar do tempo médio (a extração varia); quem já tem tempo próprio marca certo
  const tendencia = procs.includes('limpeza') && p.k !== 'carla' && p.k !== 'patricia' ? 1.12 : 1;
  let real = Math.max(3, Math.round(normal * p.ritmo * tendencia + (r.r() - 0.5) * Math.max(2, normal * 0.12)));
  let valida = true;
  // às vezes ela esquece de finalizar: medição absurda, fora do aprendizado
  if (r.chance(0.015)) { real = Math.min(normal * 4 + 60, 600 - inicio % 60); valida = false; }
  const pagamento = pagamentoAleatorio(r);
  const fimMs = deLocal(data, inicio + atraso + real);
  const pagoEm = pagamento === 'depois' ? (r.chance(0.7) ? Math.min(fimMs + r.int(1, 8) * 86400000, ctx.agoraMs - 3600000) : null) : fimMs;
  return inserir(ctx, {
    data, cliente: p.k, procs, inicio, duracao, status: 'finalizado',
    realInicio: inicio + atraso, realFim: inicio + atraso + real, valida,
    pagamento: pagamento === 'depois' && pagoEm ? 'pix' : pagamento, pagoEmMs: pagoEm,
    valor: r.chance(0.04) ? Math.max(0, procs.reduce((t, k) => t + proc(k).preco, 0) - 1000) : null,
  });
}

/** Preenche um dia comum com atendimentos e buracos naturais. */
function preencherDia(ctx: Ctx, data: DataLocal, ocupacao: number) {
  const { r } = ctx;
  const exp = EXPEDIENTE_PADRAO[diaSemana(data)];
  if (!exp) return;
  const passadoDia = data < ctx.hoje;
  // terças à tarde e sextas no fim do dia sobram mais horários (dá assunto para os Resultados)
  const ds = diaSemana(data);
  let t = exp.abre + (r.chance(0.3) ? r.int(1, 4) * 5 : 0);
  const fila = CLIENTES.filter(c => !c.led && c.k !== 'carla');
  while (t < exp.fecha) {
    if (exp.almoco && t >= exp.almoco[0] && t < exp.almoco[1]) { t = exp.almoco[1]; continue; }
    const tarde = t >= 13 * 60;
    let chanceBuraco = 1 - ocupacao;
    if (ds === 2 && tarde) chanceBuraco += 0.25;
    if (ds === 5 && t >= 16 * 60) chanceBuraco += 0.3;
    if (r.chance(chanceBuraco)) { t += r.pick([10, 15, 20, 30, 30, 45, 60]); continue; }
    const p = r.pick(fila);
    const procs: K[] = r.chance(0.85) ? [...p.usual] : [r.pick(PROCS.map(x => x.k))];
    const dur = arred5(duracaoPrevista(p, procs));
    let fimAt = t + dur;
    if (exp.almoco && t < exp.almoco[1] && fimAt > exp.almoco[0]) { t = exp.almoco[1]; continue; }
    if (fimAt > exp.fecha) break;
    if (!livre(ctx, data, t, fimAt)) { t += 5; continue; }
    if (passadoDia) passado(ctx, data, p, procs, t, dur);
    else inserir(ctx, { data, cliente: p.k, procs, inicio: t, duracao: dur, status: 'marcado' });
    fimAt = t + dur;
    t = fimAt;
  }
}

/**
 * LED Day traz muita gente diferente: não repete cliente no mesmo dia enquanto houver outra;
 * se a lista acabar, volta só quem veio há mais tempo (nunca a mesma de pouco antes).
 */
function sortearDoDia(r: R, lista: Perfil[], usados: string[]): Perfil {
  const evitar = new Set(usados.slice(-Math.max(1, lista.length - 8)));
  const opcoes = lista.filter(c => !evitar.has(c.k));
  const p = r.pick(opcoes.length ? opcoes : lista);
  usados.push(p.k);
  return p;
}

/** LED Day: muitas sessões curtas de 8h às 19h30. */
function preencherLed(ctx: Ctx, data: DataLocal, ate: number | null) {
  const { r } = ctx;
  const abre = 8 * 60, fecha = 19 * 60 + 30, almoco: [number, number] = [12 * 60 + 30, 13 * 60];
  ctx.db.prepare('INSERT OR REPLACE INTO dias_especiais (data, folga, abre, fecha, almoco_ini, almoco_fim, rotulo) VALUES (?, 0, ?, ?, ?, ?, ?)')
    .run(data, abre, fecha, almoco[0], almoco[1], 'LED Day');
  const ledProcs: K[][] = [['buco'], ['axila'], ['virilha'], ['axila', 'buco'], ['virilha', 'axila'], ['pernas'], ['axila']];
  let t = abre;
  const passadoDia = data < ctx.hoje;
  const candidatas = CLIENTES.filter(c => c.led || c.usual.some(u => ['buco', 'axila', 'virilha', 'pernas'].includes(u)));
  const usados: string[] = [];
  while (t < fecha) {
    if (t >= almoco[0] && t < almoco[1]) { t = almoco[1]; continue; }
    if (ate != null && t >= ate) break;
    if (r.chance(0.08)) { t += 5; continue; }
    const p = sortearDoDia(r, candidatas, usados);
    const procs = p.led || r.chance(0.5) ? p.usual.filter(u => ['buco', 'axila', 'virilha', 'pernas'].includes(u)) : r.pick(ledProcs);
    const lista = (procs.length ? procs : ['axila']) as K[];
    const dur = arred5(lista.reduce((s, k) => s + proc(k).tempo, 0));
    if (t < almoco[1] && t + dur > almoco[0]) { t = almoco[1]; continue; }
    if (t + dur > fecha) break;
    if (passadoDia) passado(ctx, data, p, lista, t, dur);
    else inserir(ctx, { data, cliente: p.k, procs: lista, inicio: t, duracao: dur, status: 'marcado' });
    t += dur;
  }
}

/** Minuto (no papel) em que começou o atendimento que está acontecendo agora. */
function inicioDoAtual(abre: number, N: number): number {
  return Math.max(abre + 15, Math.floor((N - 42) / 5) * 5);
}

/** Minutos de trabalho entre a e b, sem o almoço. */
function minutosUteis(a: number, b: number, almoco: [number, number] | null): number {
  let total = Math.max(0, b - a);
  if (almoco) total -= Math.max(0, Math.min(b, almoco[1]) - Math.max(a, almoco[0]));
  return total;
}

/** O horário real serve para montar um dia comum completo? */
function cabeComum(data: DataLocal, N: number): boolean {
  const exp = EXPEDIENTE_PADRAO[diaSemana(data)];
  if (!exp || N < exp.abre + 35) return false;
  const s0 = inicioDoAtual(exp.abre, N);
  const fimAtual = s0 + 50;
  if (fimAtual > exp.fecha) return false;
  if (exp.almoco && s0 < exp.almoco[1] && fimAtual > exp.almoco[0]) return false;
  return minutosUteis(fimAtual, exp.fecha, exp.almoco) >= 85;
}

function cabeLed(N: number): boolean {
  return N >= 8 * 60 + 40 && N <= 18 * 60 + 30 && !(N >= 12 * 60 + 20 && N < 13 * 60 + 15);
}

type Passo = { k: string; procs: K[]; dur: number } | { buraco: number } | { google: string; dur: number };

const DEPOIS_LONGO: Passo[] = [
  { k: 'ana', procs: ['buco', 'axila'], dur: 15 },
  { k: 'luana', procs: ['pisom'], dur: 40 },
  { buraco: 45 },
  { k: 'mariana', procs: ['sobr'], dur: 20 },
  { buraco: 10 },
  { google: 'Grupo de estudos', dur: 45 },
  { k: 'sabrina', procs: ['axila'], dur: 10 },
  { buraco: 15 },
  { k: 'carla', procs: ['limpeza'], dur: 70 },
  { k: 'simone', procs: ['sobr'], dur: 20 },
  { buraco: 30 },
  { k: 'tatiane', procs: ['virilha'], dur: 15 },
  { k: 'jessica', procs: ['buco'], dur: 5 },
];
const DEPOIS_MEDIO: Passo[] = [
  { k: 'ana', procs: ['buco', 'axila'], dur: 15 },
  { k: 'luana', procs: ['pisom'], dur: 40 },
  { buraco: 25 },
  { google: 'Grupo de estudos', dur: 45 },
  { k: 'sabrina', procs: ['axila'], dur: 10 },
  { buraco: 15 },
  { k: 'simone', procs: ['sobr'], dur: 20 },
  { k: 'jessica', procs: ['buco'], dur: 5 },
];
const DEPOIS_CURTO: Passo[] = [
  { k: 'ana', procs: ['buco', 'axila'], dur: 15 },
  { buraco: 20 },
  { google: 'Grupo de estudos', dur: 45 },
  { k: 'jessica', procs: ['buco'], dur: 5 },
];

/** O dia de hoje, montado em volta de "agora". */
function montarHoje(ctx: Ctx, tipo: TipoDemo) {
  const { r, hoje: data, agoraMin: N } = ctx;
  if (tipo === 'led') {
    // até agora: sessões feitas; a atual começou há pouco; depois, o resto do dia marcado
    preencherLedHoje(ctx, N);
    return;
  }
  const perfil = (k: string) => CLIENTES.find(c => c.k === k)!;
  const exp = EXPEDIENTE_PADRAO[diaSemana(data)]!;
  const almoco = exp.almoco;
  const S0 = inicioDoAtual(exp.abre, N);

  // antes de agora: atendimentos finalizados, com buracos naturais
  const antes: { k: string; procs: K[]; dur: number; gap: number }[] = [
    { k: 'eduarda', procs: ['buco'], dur: 5, gap: 5 },
    { k: 'fernanda', procs: ['pisom'], dur: 40, gap: 5 },
    { k: 'juliana', procs: ['sobr'], dur: 15, gap: 25 },
    { k: 'camila', procs: ['peeling'], dur: 40, gap: 10 },
    { k: 'roberta', procs: ['axila'], dur: 10, gap: 5 },
    { k: 'gabriela', procs: ['virilha', 'axila'], dur: 25, gap: 15 },
    { k: 'bruna', procs: ['axila'], dur: 10, gap: 0 },
    { k: 'debora', procs: ['pernas'], dur: 35, gap: 10 },
    { k: 'katia', procs: ['peeling'], dur: 40, gap: 5 },
    { k: 'maria', procs: ['buco'], dur: 5, gap: 20 },
    { k: 'vanessa', procs: ['limpeza'], dur: 65, gap: 0 },
    { k: 'renata', procs: ['peeling'], dur: 40, gap: 10 },
  ];
  let t = exp.abre;
  let feitos = 0;
  for (const m of antes) {
    if (almoco && t >= almoco[0] && t < almoco[1]) t = almoco[1];
    let ini = t;
    if (almoco && ini < almoco[1] && ini + m.dur > almoco[0]) ini = almoco[1];
    if (ini + m.dur > S0 - 5) continue;
    const normal = m.procs.reduce((s, x) => s + proc(x).tempo, 0);
    const real = Math.max(3, Math.round(normal * perfil(m.k).ritmo));
    const atraso = r.int(0, 4);
    const fimReal = ini + atraso + real;
    const pagamento = feitos === 2 ? 'depois' : feitos === 1 ? 'cartao' : 'pix';
    inserir(ctx, {
      data, cliente: m.k, procs: m.procs, inicio: ini, duracao: m.dur, status: 'finalizado',
      realInicio: ini + atraso, realFim: fimReal, valida: true,
      pagamento, pagoEmMs: pagamento === 'depois' ? null : deLocal(data, fimReal),
    });
    feitos++;
    t = ini + m.dur + m.gap;
  }

  // agora: Patrícia em atendimento, começou alguns minutos depois do marcado
  inserir(ctx, {
    data, cliente: 'patricia', procs: ['limpeza'], inicio: S0, duracao: 50, status: 'em_atendimento',
    realInicio: Math.min(S0 + 12, N - 3), sugerida: 50,
  });

  // depois: a próxima, espaços livres, um compromisso pessoal e o resto da tarde
  const resto = minutosUteis(S0 + 50, exp.fecha, almoco);
  const seq = resto >= 225 ? DEPOIS_LONGO : resto >= 125 ? DEPOIS_MEDIO : DEPOIS_CURTO;
  t = S0 + 50;
  for (const s of seq) {
    if (almoco && t >= almoco[0] && t < almoco[1]) t = almoco[1];
    if ('buraco' in s) { t += s.buraco; continue; }
    let ini = t;
    if (almoco && ini < almoco[1] && ini + s.dur > almoco[0]) ini = almoco[1];
    if (ini + s.dur > exp.fecha) continue;
    if ('google' in s) compromisso(ctx, data, ini, s.dur, s.google);
    else inserir(ctx, { data, cliente: s.k, procs: s.procs, inicio: ini, duracao: s.dur, status: 'marcado', sugerida: s.dur });
    t = ini + s.dur;
  }
}

function preencherLedHoje(ctx: Ctx, N: number) {
  const { r, hoje: data } = ctx;
  const abre = 8 * 60, fecha = 19 * 60 + 30, almoco: [number, number] = [12 * 60 + 30, 13 * 60];
  ctx.db.prepare('INSERT OR REPLACE INTO dias_especiais (data, folga, abre, fecha, almoco_ini, almoco_fim, rotulo) VALUES (?, 0, ?, ?, ?, ?, ?)')
    .run(data, abre, fecha, almoco[0], almoco[1], 'LED Day');
  const lista = CLIENTES.filter(c => c.led || c.usual.some(u => ['buco', 'axila', 'virilha'].includes(u)));
  const curtos: K[][] = [['buco'], ['axila'], ['virilha'], ['axila', 'buco'], ['axila']];
  let t = abre;
  let atualFeito = false;
  let buracos = 0;
  const usados: string[] = [];
  while (t < fecha) {
    if (t >= almoco[0] && t < almoco[1]) { t = almoco[1]; continue; }
    const p = sortearDoDia(r, lista, usados);
    const procs = (p.led ? p.usual : r.pick(curtos)) as K[];
    const dur = arred5(procs.reduce((s, k) => s + proc(k).tempo, 0));
    if (t < almoco[1] && t + dur > almoco[0]) { t = almoco[1]; continue; }
    if (t + dur > fecha) break;
    if (t + dur <= N - 6) passado(ctx, data, p, procs, t, dur, true);
    else if (!atualFeito) {
      inserir(ctx, { data, cliente: p.k, procs, inicio: t, duracao: dur, status: 'em_atendimento', realInicio: Math.min(N - 2, t + 6) });
      atualFeito = true;
    } else {
      // alguns espaços curtos sobrando no fim da tarde
      if (t > N + 60 && buracos < 3 && r.chance(0.15)) { t += 10; buracos++; continue; }
      inserir(ctx, { data, cliente: p.k, procs, inicio: t, duracao: dur, status: 'marcado' });
    }
    t += dur;
  }
}

export interface ResultadoDemo {
  offsetMs: number;
  simulada: boolean;
  data: DataLocal;
}

/**
 * Decide o "agora" da demonstração: o horário real, se ele permite montar um dia completo
 * (alguém finalizado, alguém em atendimento, a próxima, espaços livres e um compromisso);
 * senão um horário simulado no mesmo dia (domingo vira segunda). A tela avisa "Horário simulado".
 */
export function relogioDemo(agoraRealMs: number, tipo: TipoDemo): ResultadoDemo {
  const real = paraLocal(agoraRealMs);
  const ds = diaSemana(real.data);
  const trabalha = ds >= 1 && ds <= 6;
  const cabe = tipo === 'led' ? cabeLed(real.min) : cabeComum(real.data, real.min);
  if (trabalha && cabe) return { offsetMs: 0, simulada: false, data: real.data };
  const data = ds === 0 ? somarDias(real.data, 1) : real.data;
  const alvoMin = tipo === 'comum' && diaSemana(data) === 6 ? 10 * 60 + 12 : 14 * 60 + 12;
  const alvo = deLocal(data, alvoMin) + (agoraRealMs % 60000);
  return { offsetMs: alvo - agoraRealMs, simulada: true, data };
}

export function gerarDemo(db: Banco, agoraRealMs: number, tipo: TipoDemo = 'comum'): ResultadoDemo {
  const relogio = relogioDemo(agoraRealMs, tipo);
  const agoraMs = agoraRealMs + relogio.offsetMs;
  const local = paraLocal(agoraMs);
  const semente = Number(relogio.data.replace(/-/g, '')) + (tipo === 'led' ? 7 : 0);
  const r = prng(semente);
  const ctx: Ctx = { db, r, hoje: local.data, agoraMin: Math.floor(local.min), agoraMs, procId: {} as Record<K, string>, cliId: {}, ocupado: new Map() };

  db.transaction(() => {
    const criado = isoDe(agoraMs - 120 * 86400000);
    for (const p of PROCS) {
      const id = r.hex();
      ctx.procId[p.k] = id;
      db.prepare('INSERT INTO procedimentos (id, nome, preco, tempo_medio, ativo, criado_em, atualizado_em) VALUES (?, ?, ?, ?, 1, ?, ?)')
        .run(id, p.nome, p.preco, p.tempo, criado, criado);
    }
    CLIENTES.forEach((c, i) => {
      const id = r.hex();
      ctx.cliId[c.k] = id;
      const tel = c.tel ? `(00) 90000-${String(1001 + i).slice(-4)}` : null;
      const quando = isoDe(agoraMs - (100 - i) * 86400000);
      db.prepare('INSERT INTO clientes (id, nome, nome_busca, telefone, observacao, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, c.nome, semAcento(c.nome), tel, c.obs ?? null, quando, quando);
    });

    // LED Days: dois no histórico e um nas próximas semanas (numa quarta)
    const quarta = (base: DataLocal) => { let d = base; while (diaSemana(d) !== 3) d = somarDias(d, 1); return d; };
    const leds = new Set([quarta(somarDias(local.data, -36)), quarta(somarDias(local.data, -15)), quarta(somarDias(local.data, 8))]);

    // hoje primeiro (garante o desenho do dia), depois o histórico e o futuro
    montarHoje(ctx, tipo);
    aulasDoDia(ctx, local.data);
    for (let d = -60; d <= 24; d++) {
      if (d === 0) continue;
      const data = somarDias(local.data, d);
      if (leds.has(data)) { preencherLed(ctx, data, null); continue; }
      const ocupacao = d < 0 ? 0.78 : d <= 3 ? 0.62 : d <= 10 ? 0.42 : 0.2;
      // a faculdade: aulas fixas e, de vez em quando, uma prova ou grupo de estudos
      aulasDoDia(ctx, data);
      if (r.chance(0.22) && EXPEDIENTE_PADRAO[diaSemana(data)]) {
        const inicio = r.pick([9 * 60, 10 * 60 + 30, 14 * 60, 15 * 60 + 30, 16 * 60 + 30]);
        const dur = r.pick([45, 60, 90, 120]);
        const livre = !(ctx.ocupado.get(data) ?? []).some(([s, e]) => s < inicio + dur && e > inicio);
        if (livre && (diaSemana(data) !== 6 || inicio < 12 * 60)) compromisso(ctx, data, inicio, dur, r.pick(COMPROMISSOS));
      }
      preencherDia(ctx, data, ocupacao);
    }

    // casos do diferencial (tempo por cliente)
    const salvar = (k: string, procs: K[], minutos: number, origem: 'manual' | 'mais_rapido') =>
      db.prepare('INSERT OR REPLACE INTO tempos_cliente (cliente_id, chave, minutos, origem, atualizado_em) VALUES (?, ?, ?, ?, ?)')
        .run(ctx.cliId[k], chaveProcedimentos(procs.map(x => ctx.procId[x])), minutos, origem, isoDe(agoraMs - 20 * 86400000));
    salvar('patricia', ['limpeza'], 50, 'manual');
    salvar('juliana', ['sobr'], 15, 'mais_rapido');
    // Carla sempre leva mais que o normal: o app aprende sozinho (mediana dos últimos tempos = 70 min)
    for (const [dias, real] of [[-58, 71], [-45, 66], [-29, 72], [-12, 69]] as const) {
      let data = somarDias(local.data, dias);
      while (diaSemana(data) === 0 || diaSemana(data) === 6 || leds.has(data)) data = somarDias(data, -1);
      const inicio = 14 * 60;
      const de = isoDe(deLocal(data, inicio)), ate = isoDe(deLocal(data, inicio + 70));
      db.prepare("DELETE FROM atendimentos WHERE inicio < ? AND fim > ?").run(ate, de);
      db.prepare("DELETE FROM eventos_google WHERE origem = 'demo' AND inicio < ? AND fim > ?").run(ate, de);
      inserir(ctx, {
        data, cliente: 'carla', procs: ['limpeza'], inicio, duracao: 70, status: 'finalizado', realInicio: inicio + 2, realFim: inicio + 2 + real, valida: true,
        pagamento: 'pix', pagoEmMs: deLocal(data, inicio + 2 + real), sugerida: 70,
      });
    }

    // ela esqueceu de finalizar um atendimento no último dia útil (aparece em Pendentes)
    let ultimoUtil = somarDias(local.data, -1);
    while (diaSemana(ultimoUtil) === 0 || leds.has(ultimoUtil)) ultimoUtil = somarDias(ultimoUtil, -1);
    const especiais = [ctx.cliId.carla, ctx.cliId.patricia, ctx.cliId.juliana];
    const esquecido = db.prepare(`SELECT id FROM atendimentos WHERE status = 'finalizado' AND inicio >= ? AND inicio < ?
      AND cliente_id NOT IN (?, ?, ?) ORDER BY inicio DESC LIMIT 1`)
      .get(isoDe(deLocal(ultimoUtil, 0)), isoDe(deLocal(ultimoUtil, 24 * 60)), ...especiais) as { id: string } | undefined;
    if (esquecido) {
      db.prepare(`UPDATE atendimentos SET status = 'marcado', real_inicio = NULL, real_fim = NULL, medicao_valida = NULL,
        valor = NULL, pagamento = NULL, pago_em = NULL WHERE id = ?`).run(esquecido.id);
    }

    // evolução das clientes (ficha, sessões, fotos, planos, notas e termos)
    preencherCategorias(db);
    gerarEvolucaoDemo(db, r, ctx.cliId, agoraMs);

    gravarConfig(db, 'relogio_offset_ms', String(relogio.offsetMs));
    gravarConfig(db, 'demo_simulada', relogio.simulada ? '1' : '0');
    gravarConfig(db, 'demo_tipo', tipo);
    gravarConfig(db, 'gerado_em', isoDe(agoraRealMs));
    gravarConfig(db, 'gerado_data_real', paraLocal(agoraRealMs).data);
  })();
  return relogio;
}
