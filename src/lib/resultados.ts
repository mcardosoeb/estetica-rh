/**
 * Resultados (tela do computador): contas puras sobre um período, cobertas por testes.
 * Dinheiro em centavos, tempo em minutos, datas locais (America/Sao_Paulo).
 *
 * Regras:
 * - Recebido: o que entrou no período, pela data do pagamento. A receber: atendimentos do período ainda não pagos.
 * - Lucro só existe com despesas lançadas no período. Sem despesas, o número é "recebido", não lucro.
 * - Ganho por hora: valor dos atendimentos finalizados dividido pelas horas atendendo, com o tempo real quando
 *   foi medido direito (senão, o tempo marcado). Uma combinação divide o valor pelo preço de cada procedimento
 *   e o tempo pelo tempo de cada um.
 * - Horas livres: os mesmos espaços livres da agenda (expediente menos almoço, compromissos, atendimentos e o
 *   intervalo entre eles; espaços menores que o procedimento mais curto não contam), só do que já passou.
 * - Faltas e cancelamentos: o horário que ficou vazio conta aqui e não nas horas livres, para nada contar duas
 *   vezes. O valor só conta como perdido se pelo menos metade do horário ficou vazia (senão, foi reaproveitado).
 */
import { reais } from './dinheiro';
import type { StatusAtendimento } from './dia';
import { mesclar, subtrair, type ExpedienteDia, type Intervalo } from './horarios';
import {
  diaSemana, diasEntre, duracaoTexto, fraseDaSemana, inicioSemana, montarData, nomeDaSemana, nomeDoMes, partesData,
  somarDias, type DataLocal,
} from './tempo';
import { listaE, plural, rotuloProcedimentos } from './texto';
import type {
  CelulaGradeDTO, DespesaDTO, GanhoProcedimentoDTO, GrupoPrevistoDTO, LinhaGradeDTO, ModoPeriodo, PeriodoDTO, ResultadosDTO,
} from './tipos';

/** Abaixo disso, poucos atendimentos para conclusões gerais (média por hora, estimativa). */
export const MIN_ATENDIMENTOS = 5;
/** Mínimo de atendimentos de um procedimento para entrar nas comparações. */
export const MIN_POR_GRUPO = 3;
/** Passar do horário por menos que isso não conta. */
export const TOLERANCIA_PASSOU = 5;
/** Manhã: antes do meio-dia. */
export const MEIO_DIA = 12 * 60;
/** Período livre mais longo aceito (dias). */
export const MAXIMO_DIAS = 366;

/* ------------------------------------------------------------------ período */

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function primeiroDoMes(data: DataLocal): DataLocal {
  const [a, m] = partesData(data);
  return montarData(a, m, 1);
}

function ultimoDoMes(data: DataLocal): DataLocal {
  const [a, m] = partesData(data);
  return somarDias(m === 12 ? montarData(a + 1, 1, 1) : montarData(a, m + 1, 1), -1);
}

const menor = (a: DataLocal, b: DataLocal) => (a < b ? a : b);

/** "1 a 19 de novembro", "28 de novembro a 4 de dezembro", com o ano só quando não é o ano de referência. */
export function intervaloTexto(de: DataLocal, ate: DataLocal, anoReferencia: number): string {
  const [a1, m1, d1] = partesData(de);
  const [a2, m2, d2] = partesData(ate);
  const ano = (a: number) => (a !== anoReferencia ? ` de ${a}` : '');
  if (de === ate) return `${d1} de ${nomeDoMes(m1)}${ano(a1)}`;
  if (a1 === a2 && m1 === m2) return `${d1} a ${d2} de ${nomeDoMes(m2)}${ano(a2)}`;
  if (a1 === a2) return `${d1} de ${nomeDoMes(m1)} a ${d2} de ${nomeDoMes(m2)}${ano(a2)}`;
  return `${d1} de ${nomeDoMes(m1)} de ${a1} a ${d2} de ${nomeDoMes(m2)} de ${a2}`;
}

/**
 * Resolve o período pedido. Semana vai de segunda a domingo; mês, do dia 1 ao último dia.
 * O período anterior tem o mesmo tamanho; se o atual ainda está acontecendo, o anterior é cortado no mesmo ponto
 * (1 a 19 de dezembro é comparado com 1 a 19 de novembro).
 */
export function periodo(modo: ModoPeriodo, referencia: DataLocal, hoje: DataLocal, ateInformado?: DataLocal | null): PeriodoDTO {
  let de: DataLocal;
  let ate: DataLocal;
  if (modo === 'semana') {
    de = inicioSemana(referencia);
    ate = somarDias(de, 6);
  } else if (modo === 'mes') {
    de = primeiroDoMes(referencia);
    ate = ultimoDoMes(referencia);
  } else {
    de = referencia;
    ate = ateInformado ?? hoje;
    if (ate < de) [de, ate] = [ate, de];
    if (diasEntre(de, ate) >= MAXIMO_DIAS) ate = somarDias(de, MAXIMO_DIAS - 1);
  }
  const ateContado = menor(ate, hoje);
  const emAndamento = de <= hoje && hoje <= ate;
  const futuro = de > hoje;
  const [anoHoje] = partesData(hoje);

  let antDe: DataLocal;
  let antAte: DataLocal;
  if (modo === 'semana') {
    antDe = somarDias(de, -7);
    antAte = somarDias(emAndamento ? ateContado : ate, -7);
  } else if (modo === 'mes') {
    antDe = primeiroDoMes(somarDias(de, -1));
    const ultimoAnt = ultimoDoMes(antDe);
    antAte = emAndamento ? menor(ultimoAnt, somarDias(antDe, diasEntre(de, hoje))) : ultimoAnt;
  } else {
    const dias = diasEntre(de, futuro ? ate : ateContado) + 1;
    antDe = somarDias(de, -dias);
    antAte = somarDias(de, -1);
  }

  const [a, m] = partesData(de);
  const rotulo = modo === 'mes' ? `${maiuscula(nomeDoMes(m))}${a !== anoHoje ? ` de ${a}` : ''}` : intervaloTexto(de, ate, anoHoje);
  return {
    modo, de, ate, ateContado, rotulo, emAndamento, futuro,
    anterior: { de: antDe, ate: antAte, rotulo: intervaloTexto(antDe, antAte, anoHoje) },
  };
}

/* ------------------------------------------------------------------ atendimentos */

export interface ProcAt {
  id: string;
  nome: string;
  preco: number;
  tempo: number;
}

export interface AtResultado {
  id: string;
  chave: string;
  data: DataLocal;
  inicio: number;
  fim: number;
  status: StatusAtendimento;
  realInicio: number | null;
  realFim: number | null;
  medicaoValida: boolean | null;
  preco: number;
  valor: number | null;
  pago: boolean;
  procedimentos: ProcAt[];
}

/** Tempo real, se foi medido direito. */
export function minutosMedidos(a: AtResultado): number | null {
  if (a.status !== 'finalizado' || a.medicaoValida !== true || a.realInicio == null || a.realFim == null) return null;
  const m = a.realFim - a.realInicio;
  return m > 0 ? m : null;
}

/** Tempo atendendo: o real quando medido, senão o marcado. */
export function minutosAtendendo(a: AtResultado): { minutos: number; real: boolean } {
  const m = minutosMedidos(a);
  return m != null ? { minutos: m, real: true } : { minutos: Math.max(0, a.fim - a.inicio), real: false };
}

export const valorDe = (a: AtResultado) => a.valor ?? a.preco;

/** Divide valor (pelo preço) e tempo (pelo tempo de cada um) entre os procedimentos de um atendimento. */
export function dividir(a: AtResultado): { id: string; nome: string; valor: number; minutos: number }[] {
  const procs = a.procedimentos;
  if (!procs.length) return [];
  const { minutos } = minutosAtendendo(a);
  const valor = valorDe(a);
  const somaPreco = procs.reduce((t, p) => t + p.preco, 0);
  const somaTempo = procs.reduce((t, p) => t + p.tempo, 0);
  let restoValor = valor;
  let restoMinutos = minutos;
  return procs.map((p, i) => {
    const ultimo = i === procs.length - 1;
    const v = ultimo ? restoValor : Math.round(valor * (somaPreco > 0 ? p.preco / somaPreco : 1 / procs.length));
    const m = ultimo ? restoMinutos : minutos * (somaTempo > 0 ? p.tempo / somaTempo : 1 / procs.length);
    restoValor -= v;
    restoMinutos -= m;
    return { id: p.id, nome: p.nome, valor: v, minutos: m };
  });
}

export const porHora = (valor: number, minutos: number) => (minutos > 0 ? Math.round((valor / minutos) * 60) : 0);

export function ganhoPorHora(ats: AtResultado[]): {
  mediaHora: number | null; feitos: number; minutos: number; valor: number;
  procedimentos: GanhoProcedimentoDTO[]; poucos: { id: string; nome: string; atendimentos: number }[];
} {
  const feitos = ats.filter(a => a.status === 'finalizado');
  const porProc = new Map<string, Omit<GanhoProcedimentoDTO, 'porHora'>>();
  let valorTotal = 0;
  let minutosTotal = 0;
  for (const a of feitos) {
    const { minutos, real } = minutosAtendendo(a);
    valorTotal += valorDe(a);
    minutosTotal += minutos;
    for (const parte of dividir(a)) {
      const p = porProc.get(parte.id) ?? { id: parte.id, nome: parte.nome, atendimentos: 0, minutos: 0, valor: 0, comTempoReal: 0 };
      p.atendimentos += 1;
      p.minutos += parte.minutos;
      p.valor += parte.valor;
      if (real) p.comTempoReal += 1;
      porProc.set(parte.id, p);
    }
  }
  const lista = [...porProc.values()].map(p => ({ ...p, minutos: Math.round(p.minutos), porHora: porHora(p.valor, p.minutos) }));
  return {
    mediaHora: feitos.length >= MIN_ATENDIMENTOS && minutosTotal > 0 ? porHora(valorTotal, minutosTotal) : null,
    feitos: feitos.length,
    minutos: Math.round(minutosTotal),
    valor: valorTotal,
    procedimentos: lista.filter(p => p.atendimentos >= MIN_POR_GRUPO).sort((x, y) => y.porHora - x.porHora || x.nome.localeCompare(y.nome)),
    poucos: lista.filter(p => p.atendimentos < MIN_POR_GRUPO)
      .sort((x, y) => y.atendimentos - x.atendimentos || x.nome.localeCompare(y.nome))
      .map(p => ({ id: p.id, nome: p.nome, atendimentos: p.atendimentos })),
  };
}

/* ------------------------------------------------------------------ tempo de cada dia */

export interface DiaResultado {
  data: DataLocal;
  /** null = folga ou dia sem expediente. */
  expediente: ExpedienteDia | null;
  /** Até que minuto o dia já passou (1440 para dias anteriores, agora para hoje). */
  limite: number;
  /** Compromissos que ocupam horário (Google Agenda), em minutos do dia. */
  bloqueios: Intervalo[];
  atendimentos: AtResultado[];
}

export interface PerdaAt {
  id: string;
  status: 'faltou' | 'cancelado';
  preco: number;
  /** Minutos do expediente que ficaram vazios por causa dela. */
  vazio: number;
  /** Pelo menos metade do horário ficou vazia: o valor conta como perdido. */
  contaValor: boolean;
}

export interface TempoDia {
  data: DataLocal;
  disponivel: number;
  livre: number;
  perdido: number;
  /** Expediente que já passou em cada parte do dia (sem almoço, antes de tirar compromissos). */
  passouManha: number;
  passouTarde: number;
  /** O expediente do dia tem manhã / tarde (mesmo que ainda não tenha chegado). */
  abreManha: boolean;
  abreTarde: boolean;
  dispManha: number;
  dispTarde: number;
  livreManha: number;
  livreTarde: number;
  perdas: PerdaAt[];
}

const soma = (l: Intervalo[]) => mesclar(l).reduce((t, [s, e]) => t + (e - s), 0);

function intersecao(a: Intervalo[], b: Intervalo[]): Intervalo[] {
  const saida: Intervalo[] = [];
  for (const [s1, e1] of mesclar(a)) {
    for (const [s2, e2] of mesclar(b)) {
      const s = Math.max(s1, s2);
      const e = Math.min(e1, e2);
      if (e > s) saida.push([s, e]);
    }
  }
  return mesclar(saida);
}

const MANHA: Intervalo[] = [[0, MEIO_DIA]];
const TARDE: Intervalo[] = [[MEIO_DIA, 2880]];

export function tempoDoDia(d: DiaResultado, intervaloEntre: number, menorProcedimento: number): TempoDia {
  const exp = d.expediente;
  const fimContado = exp ? Math.min(exp.fecha, d.limite) : 0;
  const base: Intervalo[] = exp && fimContado > exp.abre ? subtrair([[exp.abre, fimContado]], exp.almoco ? [exp.almoco] : []) : [];
  const diaTodo: Intervalo[] = exp && exp.fecha > exp.abre ? subtrair([[exp.abre, exp.fecha]], exp.almoco ? [exp.almoco] : []) : [];
  const disponiveis = subtrair(base, d.bloqueios);

  const ocupados: Intervalo[] = [];
  for (const a of d.atendimentos) {
    if (a.status === 'cancelado' || a.status === 'faltou') continue;
    const ate = a.status === 'em_atendimento' ? Math.max(a.fim, d.limite) : a.fim;
    ocupados.push([a.inicio - intervaloEntre, ate + intervaloEntre]);
    if (minutosMedidos(a) != null) ocupados.push([a.realInicio! - intervaloEntre, a.realFim! + intervaloEntre]);
  }

  // faltas primeiro, depois cancelamentos; cada pedaço vazio é de uma só (dois cancelamentos no mesmo horário não somam)
  const perdidos = d.atendimentos
    .filter(a => (a.status === 'faltou' || a.status === 'cancelado') && a.inicio < d.limite)
    .sort((x, y) => Number(x.status === 'cancelado') - Number(y.status === 'cancelado') || x.inicio - y.inicio);
  const vaziosContados: Intervalo[] = [];
  const perdas: PerdaAt[] = [];
  for (const a of perdidos) {
    const horario: Intervalo = [a.inicio, Math.min(a.fim, d.limite)];
    const vazios = subtrair([horario], [...ocupados, ...vaziosContados]);
    const duracao = horario[1] - horario[0];
    vaziosContados.push(...vazios);
    perdas.push({
      id: a.id,
      status: a.status as 'faltou' | 'cancelado',
      preco: a.preco,
      vazio: soma(intersecao(vazios, disponiveis)),
      contaValor: duracao > 0 && soma(vazios) * 2 >= duracao,
    });
  }

  const livres = subtrair(disponiveis, [...ocupados, ...vaziosContados]).filter(([s, e]) => e - s >= Math.max(1, menorProcedimento));
  return {
    data: d.data,
    disponivel: soma(disponiveis),
    livre: soma(livres),
    perdido: soma(intersecao(vaziosContados, disponiveis)),
    passouManha: soma(intersecao(base, MANHA)),
    passouTarde: soma(intersecao(base, TARDE)),
    abreManha: soma(intersecao(diaTodo, MANHA)) > 0,
    abreTarde: soma(intersecao(diaTodo, TARDE)) > 0,
    dispManha: soma(intersecao(disponiveis, MANHA)),
    dispTarde: soma(intersecao(disponiveis, TARDE)),
    livreManha: soma(intersecao(livres, MANHA)),
    livreTarde: soma(intersecao(livres, TARDE)),
    perdas,
  };
}

/**
 * Dias da semana (segunda primeiro) por manhã e tarde: quanto sobrou livre por dia, em média.
 * Conta cada dia em que aquela parte do expediente já passou (um dia todo tomado por compromissos conta como zero livre).
 * Célula null = fechado; célula com dias 0 = abre, mas ainda não chegou (hoje à tarde, por exemplo).
 */
export function gradeLivre(tempos: TempoDia[]): LinhaGradeDTO[] {
  const linhas: LinhaGradeDTO[] = [];
  for (const ds of [1, 2, 3, 4, 5, 6, 0]) {
    const dias = tempos.filter(t => diaSemana(t.data) === ds);
    const celula = (passou: (t: TempoDia) => number, abre: (t: TempoDia) => boolean, disp: (t: TempoDia) => number, livre: (t: TempoDia) => number): CelulaGradeDTO | null => {
      const com = dias.filter(t => passou(t) > 0);
      if (!com.length) return dias.some(abre) ? { dias: 0, disponivel: 0, livre: 0, media: 0 } : null;
      const totalLivre = com.reduce((s, t) => s + livre(t), 0);
      return { dias: com.length, disponivel: com.reduce((s, t) => s + disp(t), 0), livre: totalLivre, media: Math.round(totalLivre / com.length) };
    };
    const manha = celula(t => t.passouManha, t => t.abreManha, t => t.dispManha, t => t.livreManha);
    const tarde = celula(t => t.passouTarde, t => t.abreTarde, t => t.dispTarde, t => t.livreTarde);
    if (manha || tarde) linhas.push({ diaSemana: ds, nome: nomeDaSemana(ds), manha, tarde });
  }
  return linhas;
}

export function resumoPerdas(tempos: TempoDia[]): ResultadosDTO['perdas'] {
  const todas = tempos.flatMap(t => t.perdas);
  const faltas = todas.filter(p => p.status === 'faltou');
  const cancel = todas.filter(p => p.status === 'cancelado');
  const valor = (l: PerdaAt[]) => l.filter(p => p.contaValor).reduce((s, p) => s + p.preco, 0);
  return {
    faltas: faltas.length,
    faltasValor: valor(faltas),
    cancelamentos: cancel.length,
    cancelamentosValor: valor(cancel),
    reaproveitados: todas.filter(p => !p.contaValor).length,
    minutos: tempos.reduce((s, t) => s + t.perdido, 0),
  };
}

/* ------------------------------------------------------------------ previsto x real */

export function previstoReal(ats: AtResultado[]): { medidos: number; grupos: GrupoPrevistoDTO[] } {
  const grupos = new Map<string, { rotulo: string; medidos: number; passou: number; diferenca: number }>();
  let medidos = 0;
  for (const a of ats) {
    const real = minutosMedidos(a);
    if (real == null) continue;
    medidos++;
    const marcado = a.fim - a.inicio;
    const g = grupos.get(a.chave) ?? { rotulo: rotuloProcedimentos(a.procedimentos.map(p => p.nome)), medidos: 0, passou: 0, diferenca: 0 };
    g.medidos += 1;
    if (real > marcado + TOLERANCIA_PASSOU) g.passou += 1;
    g.diferenca += real - marcado;
    grupos.set(a.chave, g);
  }
  return {
    medidos,
    grupos: [...grupos.entries()]
      .filter(([, g]) => g.medidos >= MIN_POR_GRUPO)
      .map(([chave, g]) => ({ chave, rotulo: g.rotulo, medidos: g.medidos, passou: g.passou, diferencaMedia: Math.round(g.diferenca / g.medidos) }))
      .sort((x, y) => y.passou / y.medidos - x.passou / x.medidos || y.diferencaMedia - x.diferencaMedia || x.rotulo.localeCompare(y.rotulo)),
  };
}

/* ------------------------------------------------------------------ tudo junto */

export interface EntradaResultados {
  periodo: PeriodoDTO;
  /** Dias do período que já começaram (de `de` até `ateContado`). */
  dias: DiaResultado[];
  recebido: number;
  recebidoAnterior: number;
  feitosAnterior: number;
  anteriorTemDados: boolean;
  despesas: DespesaDTO[];
  sugestoesDespesa: string[];
  intervaloEntre: number;
  menorProcedimento: number;
}

/** Estimativa de quanto as horas livres renderiam, arredondada de 10 em 10 reais. */
export function estimar(livre: number, mediaHora: number | null): number | null {
  if (mediaHora == null || livre <= 0) return null;
  return Math.round(((livre / 60) * mediaHora) / 1000) * 1000;
}

export function montarResultados(e: EntradaResultados): ResultadosDTO {
  const ats = e.dias.flatMap(d => d.atendimentos);
  const tempos = e.dias.map(d => tempoDoDia(d, e.intervaloEntre, e.menorProcedimento));
  const ganho = ganhoPorHora(ats);
  const feitos = ats.filter(a => a.status === 'finalizado');
  const naoPagos = feitos.filter(a => !a.pago);
  const semFinalizar = e.dias.reduce((n, d) => n + d.atendimentos.filter(a =>
    (a.status === 'marcado' && a.fim <= d.limite) || (a.status === 'em_atendimento' && d.limite >= 1440)).length, 0);
  const despesas = e.despesas.reduce((s, x) => s + x.valor, 0);
  const livre = tempos.reduce((s, t) => s + t.livre, 0);
  const valorEstimado = estimar(livre, ganho.mediaHora);
  return {
    periodo: e.periodo,
    poucosDados: feitos.length < MIN_ATENDIMENTOS,
    semFinalizar,
    dinheiro: {
      recebido: e.recebido,
      recebidoAnterior: e.recebidoAnterior,
      aReceber: naoPagos.reduce((s, a) => s + valorDe(a), 0),
      aReceberQtd: naoPagos.length,
      despesas,
      lucro: e.despesas.length ? e.recebido - despesas : null,
    },
    atendimentos: { feitos: feitos.length, feitosAnterior: e.feitosAnterior, anteriorTemDados: e.anteriorTemDados },
    tempo: {
      disponivel: tempos.reduce((s, t) => s + t.disponivel, 0),
      livre,
      perdido: tempos.reduce((s, t) => s + t.perdido, 0),
      atendendo: ganho.minutos,
      grade: gradeLivre(tempos),
      diasMaisLivres: tempos.filter(t => t.livre >= 60).sort((x, y) => y.livre - x.livre || x.data.localeCompare(y.data)).slice(0, 3)
        .map(t => ({ data: t.data, livre: t.livre })),
    },
    ganho: { mediaHora: ganho.mediaHora, procedimentos: ganho.procedimentos, poucos: ganho.poucos },
    estimativa: valorEstimado != null && ganho.mediaHora != null ? { livre, mediaHora: ganho.mediaHora, valor: valorEstimado } : null,
    perdas: resumoPerdas(tempos),
    previsto: previstoReal(ats),
    despesas: e.despesas,
    sugestoesDespesa: e.sugestoesDespesa,
  };
}

/* ------------------------------------------------------------------ títulos com a conclusão */

/** Ganho por hora arredondado em reais: "R$ 525 por hora". */
export const porHoraTexto = (centavosHora: number) => `${reais(Math.round(centavosHora / 100) * 100)} por hora`;

export function tituloGanho(procs: GanhoProcedimentoDTO[]): string {
  if (!procs.length) return 'Ainda há poucos atendimentos para comparar os procedimentos';
  if (procs.length === 1) return `${procs[0].nome} rende ${porHoraTexto(procs[0].porHora)}`;
  return `${procs[0].nome} é o que mais rende por hora: ${reais(Math.round(procs[0].porHora / 100) * 100)}`;
}

/** A célula com mais horário livre por dia, em média. */
export function maisLivre(grade: LinhaGradeDTO[]): { linha: LinhaGradeDTO; parte: 'manha' | 'tarde'; celula: CelulaGradeDTO } | null {
  let melhor: { linha: LinhaGradeDTO; parte: 'manha' | 'tarde'; celula: CelulaGradeDTO } | null = null;
  for (const linha of grade) {
    for (const parte of ['manha', 'tarde'] as const) {
      const celula = linha[parte];
      if (celula && celula.dias > 0 && (!melhor || celula.media > melhor.celula.media)) melhor = { linha, parte, celula };
    }
  }
  return melhor;
}

export function tituloGrade(grade: LinhaGradeDTO[]): string {
  const m = maisLivre(grade);
  if (!m) return 'Ainda não há expediente passado neste período';
  if (m.celula.media < 15) return 'Quase não sobrou horário livre no período';
  const quando = maiuscula(`${fraseDaSemana(m.linha.diaSemana)} ${m.parte === 'manha' ? 'de manhã' : 'à tarde'}`);
  return m.celula.dias > 1
    ? `${quando} é quando mais sobra horário: ${duracaoTexto(m.celula.media)} livre por dia, em média`
    : `${quando} foi quando mais sobrou horário: ${duracaoTexto(m.celula.livre)} livre`;
}

export function tituloPerdas(p: ResultadosDTO['perdas']): string {
  if (!p.faltas && !p.cancelamentos) return 'Nenhuma falta ou cancelamento no período';
  const partes: string[] = [];
  if (p.faltas) partes.push(`${p.faltas} ${plural(p.faltas, 'falta', 'faltas')}`);
  if (p.cancelamentos) partes.push(`${p.cancelamentos} ${plural(p.cancelamentos, 'cancelamento', 'cancelamentos')}`);
  const valor = p.faltasValor + p.cancelamentosValor;
  const total = p.faltas + p.cancelamentos;
  return valor > 0
    ? `${listaE(partes)}: ${reais(valor)} que não entraram`
    : `${listaE(partes)}, ${plural(total, 'com o horário preenchido', 'todos com o horário preenchido')} de novo`;
}

export function tituloPrevisto(grupos: GrupoPrevistoDTO[]): string {
  const g = grupos[0];
  if (!g) return 'Ainda há poucos atendimentos com tempo medido para comparar';
  const fracao = g.passou / g.medidos;
  if (fracao >= 0.5) return `${g.rotulo} costuma passar do horário: ${g.passou} de ${g.medidos} vezes`;
  if (fracao >= 0.25) return `${g.rotulo} às vezes passa do horário: ${g.passou} de ${g.medidos} vezes`;
  return 'Os atendimentos costumam caber no horário marcado';
}

/** "R$ 2.130 a mais que em 1 a 19 de novembro". */
export function textoVariacao(
  atual: number, anterior: number, formatar: (n: number) => string, rotuloAnterior: string, temDados = true,
): { sentido: 'mais' | 'menos' | 'igual'; texto: string } | null {
  if (!temDados) return null;
  const dif = atual - anterior;
  if (dif === 0) return { sentido: 'igual', texto: `Igual a ${rotuloAnterior}` };
  return { sentido: dif > 0 ? 'mais' : 'menos', texto: `${formatar(Math.abs(dif))} a ${dif > 0 ? 'mais' : 'menos'} que em ${rotuloAnterior}` };
}
