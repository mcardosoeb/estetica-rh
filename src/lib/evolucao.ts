/**
 * Evolução da cliente: ficha de saúde, alertas, áreas do corpo, sessões, notas da pele, planos, cuidados e termos.
 * Regras puras (sem banco). Os alertas lembram; quem decide é a profissional.
 */
import { diasEntre, somarDias, type DataLocal } from './tempo';

/* ------------------------------------------------------------------ tipos de procedimento */

export type Categoria = 'led' | 'laser' | 'facial' | 'outro';

export const CATEGORIAS: { k: Categoria; nome: string; sub: string }[] = [
  { k: 'led', nome: 'Epilação (LED ou laser)', sub: 'Remoção de pelos' },
  { k: 'laser', nome: 'Laser na pele', sub: 'PISOM, rejuvenescimento, manchas' },
  { k: 'facial', nome: 'Facial', sub: 'Limpeza, peeling, tratamentos de pele' },
  { k: 'outro', nome: 'Outro', sub: 'Sobrancelha, massagem e afins' },
];

/** Palpite pelo nome (só ao criar a coluna e ao criar um procedimento novo; ela pode trocar). */
export function categoriaPeloNome(nome: string): Categoria {
  const n = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bled\b|epila|depila|fotodepila/.test(n)) return 'led';
  if (/pisom|laser|lavieen|fraciona|ultraformer|radiofreq/.test(n)) return 'laser';
  if (/limpeza|peeling|facial|pele|microagulh|dermaplan|hidrata|skin|acne|mancha|rejuvenesc/.test(n)) return 'facial';
  return 'outro';
}

/* ------------------------------------------------------------------ ficha de saúde */

export interface Pergunta {
  k: string;
  texto: string;
  /** Pede um detalhe quando a resposta é sim (qual remédio, qual alergia...). */
  detalhe?: string;
  /** O que fazer em cada tipo de procedimento quando a resposta é sim. */
  efeito: Partial<Record<Categoria, Nivel>>;
  /** Frase do alerta. */
  alerta: string;
}

export type Nivel = 'evitar' | 'atencao';

export const PERGUNTAS: Pergunta[] = [
  { k: 'gestante', texto: 'Está grávida ou pode estar?', efeito: { led: 'evitar', laser: 'evitar', facial: 'atencao' }, alerta: 'Gestante' },
  { k: 'amamentando', texto: 'Está amamentando?', efeito: { laser: 'atencao', facial: 'atencao' }, alerta: 'Amamentando' },
  { k: 'isotretinoina', texto: 'Usou isotretinoína (Roacutan) nos últimos 6 meses?', efeito: { led: 'evitar', laser: 'evitar', facial: 'evitar' }, alerta: 'Isotretinoína nos últimos 6 meses' },
  { k: 'acidos', texto: 'Usa ácidos ou retinoides na pele?', detalhe: 'Quais?', efeito: { laser: 'atencao', facial: 'atencao' }, alerta: 'Usa ácidos ou retinoides' },
  { k: 'fotossensibilizante', texto: 'Toma remédio que deixa a pele sensível ao sol?', detalhe: 'Qual? (antibiótico, anti-inflamatório, antidepressivo...)', efeito: { led: 'evitar', laser: 'evitar', facial: 'atencao' }, alerta: 'Remédio fotossensibilizante' },
  { k: 'medicamentos', texto: 'Toma algum outro remédio?', detalhe: 'Quais?', efeito: {}, alerta: 'Remédios em uso' },
  { k: 'anticoagulante', texto: 'Toma anticoagulante ou AAS?', efeito: { laser: 'atencao', facial: 'atencao' }, alerta: 'Anticoagulante' },
  { k: 'alergia', texto: 'Tem alguma alergia?', detalhe: 'A quê? (cosméticos, anestésico, látex...)', efeito: { led: 'atencao', laser: 'atencao', facial: 'atencao', outro: 'atencao' }, alerta: 'Alergia' },
  { k: 'sol', texto: 'Tomou sol ou bronzeou nos últimos 15 dias?', efeito: { led: 'evitar', laser: 'evitar', facial: 'atencao' }, alerta: 'Sol ou bronzeado recente' },
  { k: 'herpes', texto: 'Tem herpes (labial ou outra)?', efeito: { laser: 'atencao', facial: 'atencao', led: 'atencao' }, alerta: 'Herpes' },
  { k: 'queloide', texto: 'Tem tendência a queloide ou cicatriz alta?', efeito: { laser: 'evitar', facial: 'atencao', led: 'atencao' }, alerta: 'Queloide' },
  { k: 'manchas_escurecem', texto: 'A pele mancha fácil depois de machucados ou espinhas?', efeito: { laser: 'atencao', led: 'atencao', facial: 'atencao' }, alerta: 'Pele que mancha fácil' },
  { k: 'lesao', texto: 'Tem ferida, infecção ou irritação na área a tratar?', efeito: { led: 'evitar', laser: 'evitar', facial: 'evitar', outro: 'atencao' }, alerta: 'Lesão na área' },
  { k: 'doenca_pele', texto: 'Tem vitiligo, psoríase, rosácea ou outra doença de pele?', detalhe: 'Qual?', efeito: { led: 'atencao', laser: 'atencao', facial: 'atencao' }, alerta: 'Doença de pele' },
  { k: 'cancer', texto: 'Já teve câncer de pele ou está em tratamento de câncer?', efeito: { led: 'evitar', laser: 'evitar', facial: 'atencao' }, alerta: 'Câncer (pele ou em tratamento)' },
  { k: 'diabetes', texto: 'Tem diabetes?', efeito: { laser: 'atencao', facial: 'atencao', led: 'atencao' }, alerta: 'Diabetes' },
  { k: 'epilepsia', texto: 'Tem epilepsia ou convulsões?', efeito: { led: 'atencao', laser: 'atencao' }, alerta: 'Epilepsia' },
  { k: 'hormonal', texto: 'Tem alteração hormonal (ovário policístico, tireoide)?', detalhe: 'Qual?', efeito: { led: 'atencao' }, alerta: 'Alteração hormonal (pelos podem voltar mais)' },
  { k: 'metal', texto: 'Tem marcapasso, implante metálico ou preenchimento na área?', detalhe: 'Onde?', efeito: { laser: 'atencao', facial: 'atencao' }, alerta: 'Marcapasso, metal ou preenchimento' },
  { k: 'cirurgia', texto: 'Fez cirurgia ou procedimento estético nos últimos 3 meses?', detalhe: 'Qual e quando?', efeito: { laser: 'atencao', facial: 'atencao', led: 'atencao' }, alerta: 'Cirurgia ou procedimento recente' },
];

export const PERGUNTA_POR_CHAVE = new Map(PERGUNTAS.map(p => [p.k, p]));

export interface Resposta { sim: boolean; detalhe?: string | null }
export type Respostas = Record<string, Resposta>;

export const FOTOTIPOS: { n: number; nome: string; sub: string; cor: string }[] = [
  { n: 1, nome: 'I', sub: 'Muito clara, sempre queima, nunca bronzeia', cor: '#F6E3D4' },
  { n: 2, nome: 'II', sub: 'Clara, queima fácil, bronzeia pouco', cor: '#EDCFB5' },
  { n: 3, nome: 'III', sub: 'Morena clara, queima às vezes, bronzeia', cor: '#D9AD86' },
  { n: 4, nome: 'IV', sub: 'Morena, queima pouco, bronzeia fácil', cor: '#B58357' },
  { n: 5, nome: 'V', sub: 'Morena escura, raramente queima', cor: '#8A5A36' },
  { n: 6, nome: 'VI', sub: 'Negra, nunca queima', cor: '#4E3220' },
];

export const TIPOS_PELE = ['Normal', 'Seca', 'Oleosa', 'Mista', 'Sensível'] as const;
export const CORES_PELO = ['Preto', 'Castanho escuro', 'Castanho claro', 'Loiro', 'Ruivo', 'Branco ou grisalho'] as const;
export const ESPESSURAS_PELO = ['Fino', 'Médio', 'Grosso'] as const;

export interface Ficha {
  respostas: Respostas;
  fototipo: number | null;
  tipoPele: string | null;
  peloCor: string | null;
  peloEspessura: string | null;
}

export interface Alerta { k: string; nivel: Nivel; texto: string; detalhe: string | null }

/** Alertas da ficha para os tipos de procedimento informados (sem tipos: todos os "sim" que importam). */
export function alertasDaFicha(ficha: Ficha | null, categorias?: Categoria[]): Alerta[] {
  if (!ficha) return [];
  const cats = categorias && categorias.length ? categorias : null;
  const lista: Alerta[] = [];
  for (const p of PERGUNTAS) {
    const r = ficha.respostas[p.k];
    if (!r?.sim) continue;
    let nivel: Nivel | null = null;
    if (cats) {
      for (const c of cats) {
        const e = p.efeito[c];
        if (e === 'evitar') nivel = 'evitar';
        else if (e === 'atencao' && nivel !== 'evitar') nivel = 'atencao';
      }
      // outros remédios sempre aparecem, como lembrete leve
      if (!nivel && p.k === 'medicamentos') nivel = 'atencao';
    } else {
      nivel = Object.values(p.efeito).includes('evitar') ? 'evitar' : 'atencao';
    }
    if (nivel) lista.push({ k: p.k, nivel, texto: p.alerta, detalhe: r.detalhe?.trim() || null });
  }
  const temLed = !cats || cats.includes('led');
  const temLuz = !cats || cats.includes('led') || cats.includes('laser');
  if (temLuz && ficha.fototipo != null && ficha.fototipo >= 5) {
    lista.push({ k: 'fototipo', nivel: 'atencao', texto: `Fototipo ${FOTOTIPOS[ficha.fototipo - 1].nome}: conferir parâmetros e fazer teste`, detalhe: null });
  }
  if (temLed && ficha.peloCor && /Loiro|Ruivo|Branco/.test(ficha.peloCor)) {
    lista.push({ k: 'pelo', nivel: 'atencao', texto: `Pelo ${ficha.peloCor.toLowerCase()}: a luz responde pouco`, detalhe: null });
  }
  return lista.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'evitar' ? -1 : 1));
}

/** A ficha está velha? (mais de 6 meses sem atualizar: vale pedir de novo). */
export function fichaVencida(atualizadaEm: DataLocal, hoje: DataLocal): boolean {
  return diasEntre(atualizadaEm, hoje) > 183;
}

/* ------------------------------------------------------------------ áreas do corpo */

export type Vista = 'rosto' | 'frente' | 'costas';

export interface Area { k: string; nome: string; vista: Vista[] }

export const AREAS: Area[] = [
  { k: 'rosto', nome: 'Rosto inteiro', vista: ['rosto'] },
  { k: 'testa', nome: 'Testa', vista: ['rosto'] },
  { k: 'olhos', nome: 'Olhos', vista: ['rosto'] },
  { k: 'nariz', nome: 'Nariz', vista: ['rosto'] },
  { k: 'bochechas', nome: 'Bochechas', vista: ['rosto'] },
  { k: 'buco', nome: 'Buço', vista: ['rosto'] },
  { k: 'queixo', nome: 'Queixo', vista: ['rosto'] },
  { k: 'pescoco', nome: 'Pescoço', vista: ['rosto', 'frente'] },
  { k: 'colo', nome: 'Colo', vista: ['frente'] },
  { k: 'axilas', nome: 'Axilas', vista: ['frente'] },
  { k: 'bracos', nome: 'Braços', vista: ['frente', 'costas'] },
  { k: 'maos', nome: 'Mãos', vista: ['frente', 'costas'] },
  { k: 'areolas', nome: 'Aréolas', vista: ['frente'] },
  { k: 'abdomen', nome: 'Abdômen', vista: ['frente'] },
  { k: 'linha_alba', nome: 'Linha alba', vista: ['frente'] },
  { k: 'virilha', nome: 'Virilha', vista: ['frente'] },
  { k: 'coxas', nome: 'Coxas', vista: ['frente', 'costas'] },
  { k: 'pernas', nome: 'Pernas', vista: ['frente', 'costas'] },
  { k: 'pes', nome: 'Pés', vista: ['frente'] },
  { k: 'nuca', nome: 'Nuca', vista: ['costas'] },
  { k: 'costas', nome: 'Costas', vista: ['costas'] },
  { k: 'lombar', nome: 'Lombar', vista: ['costas'] },
  { k: 'gluteos', nome: 'Glúteos', vista: ['costas'] },
];

export const AREA_POR_CHAVE = new Map(AREAS.map(a => [a.k, a]));
export const nomeArea = (k: string) => AREA_POR_CHAVE.get(k)?.nome ?? k;

/** Áreas prováveis pelo nome do procedimento ("LED axila" -> axilas). */
export function areasPeloNome(nome: string): string[] {
  const n = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const achou: string[] = [];
  const regras: [RegExp, string][] = [
    [/buco/, 'buco'], [/axila/, 'axilas'], [/virilha/, 'virilha'], [/perna/, 'pernas'], [/coxa/, 'coxas'],
    [/braco/, 'bracos'], [/costa/, 'costas'], [/abdom|barriga/, 'abdomen'], [/queixo/, 'queixo'], [/rosto|facial|face|limpeza|peeling|pisom/, 'rosto'],
    [/pescoco/, 'pescoco'], [/colo\b/, 'colo'], [/glute|bumbum/, 'gluteos'], [/areola/, 'areolas'], [/linha alba|umbigo/, 'linha_alba'],
    [/nuca/, 'nuca'], [/lombar/, 'lombar'], [/\bpes\b|pe\b/, 'pes'], [/\bmaos?\b/, 'maos'], [/testa/, 'testa'],
  ];
  for (const [re, k] of regras) if (re.test(n) && !achou.includes(k)) achou.push(k);
  return achou;
}

/* ------------------------------------------------------------------ sessão */

export const REACOES = [
  { k: 'nenhuma', nome: 'Nenhuma' },
  { k: 'vermelhidao', nome: 'Vermelhidão' },
  { k: 'ardor', nome: 'Ardor' },
  { k: 'inchaco', nome: 'Inchaço' },
  { k: 'foliculite', nome: 'Bolinhas (foliculite)' },
  { k: 'bolha', nome: 'Bolha' },
  { k: 'mancha', nome: 'Mancha' },
  { k: 'crosta', nome: 'Crostinha' },
] as const;

export const nomeReacao = (k: string) => REACOES.find(r => r.k === k)?.nome ?? k;

export interface Parametros { energia?: string | null; ponteira?: string | null; passadas?: number | null; outros?: string | null }

export function textoParametros(p: Parametros | null | undefined): string {
  if (!p) return '';
  const partes: string[] = [];
  if (p.energia) partes.push(p.energia);
  if (p.ponteira) partes.push(`ponteira ${p.ponteira}`);
  if (p.passadas) partes.push(`${p.passadas} ${p.passadas === 1 ? 'passada' : 'passadas'}`);
  if (p.outros) partes.push(p.outros);
  return partes.join(', ');
}

/* ------------------------------------------------------------------ notas da pele */

export const CRITERIOS_PELE = [
  { k: 'manchas', nome: 'Manchas' },
  { k: 'acne', nome: 'Acne' },
  { k: 'poros', nome: 'Poros' },
  { k: 'linhas', nome: 'Linhas e rugas' },
  { k: 'oleosidade', nome: 'Oleosidade' },
  { k: 'flacidez', nome: 'Flacidez' },
  { k: 'sensibilidade', nome: 'Vermelhidão e sensibilidade' },
] as const;

export type NotasPele = Partial<Record<(typeof CRITERIOS_PELE)[number]['k'], number>>;

export const ROTULO_NOTA = ['Nada', 'Muito pouco', 'Pouco', 'Moderado', 'Bastante', 'Muito'];

/** "Manchas: de 4 para 2" para cada critério com pelo menos duas notas. Menor é melhor. */
export function resumoEvolucaoPele(avaliacoes: { data: DataLocal; notas: NotasPele }[]): { k: string; nome: string; primeira: number; ultima: number; pontos: { data: DataLocal; nota: number }[] }[] {
  const ordem = [...avaliacoes].sort((a, b) => a.data.localeCompare(b.data));
  const res = [];
  for (const c of CRITERIOS_PELE) {
    const pontos = ordem.filter(a => typeof a.notas[c.k] === 'number').map(a => ({ data: a.data, nota: a.notas[c.k] as number }));
    if (!pontos.length) continue;
    res.push({ k: c.k, nome: c.nome, primeira: pontos[0].nota, ultima: pontos[pontos.length - 1].nota, pontos });
  }
  return res;
}

/* ------------------------------------------------------------------ plano de tratamento */

export interface PlanoBase { area: string; total: number; intervaloDias: number }

/** Sessão atual de um plano e a data sugerida para a próxima. */
export function situacaoPlano(plano: PlanoBase, sessoes: DataLocal[], hoje: DataLocal): { feitas: number; total: number; proxima: DataLocal | null; atrasada: boolean; concluido: boolean } {
  const feitas = sessoes.length;
  const concluido = feitas >= plano.total;
  if (concluido) return { feitas, total: plano.total, proxima: null, atrasada: false, concluido };
  const ultima = [...sessoes].sort().at(-1) ?? null;
  const proxima = ultima ? somarDias(ultima, plano.intervaloDias) : hoje;
  return { feitas, total: plano.total, proxima, atrasada: diasEntre(proxima, hoje) > 7, concluido };
}

/** Intervalo comum entre sessões (sugestão ao criar um plano). */
export function intervaloSugerido(categoria: Categoria, area: string): number {
  if (categoria === 'led') return ['buco', 'queixo', 'rosto', 'axilas'].includes(area) ? 30 : 45;
  if (categoria === 'laser') return 30;
  if (categoria === 'facial') return 21;
  return 30;
}

export function totalSugerido(categoria: Categoria): number {
  return categoria === 'led' ? 8 : categoria === 'laser' ? 4 : categoria === 'facial' ? 6 : 4;
}

/* ------------------------------------------------------------------ cuidados depois da sessão */

export const CUIDADOS_PADRAO: Record<Categoria, string> = {
  led: [
    'Cuidados depois da epilação:',
    '• Nada de sol na área por 7 dias. Se não der para cobrir, use protetor FPS 50.',
    '• Evite piscina, mar, sauna e academia pesada por 48 horas.',
    '• Não use desodorante com álcool, ácidos ou esfoliante na área por 3 dias.',
    '• Entre as sessões, não use cera, pinça nem linha. Pode raspar com lâmina.',
    '• Vermelhidão leve é normal e passa em algumas horas.',
  ].join('\n'),
  laser: [
    'Cuidados depois do laser:',
    '• Protetor solar FPS 50 todos os dias, reaplicando a cada 3 horas, mesmo em casa.',
    '• Nada de sol direto por 15 dias.',
    '• Não use ácidos, retinoides nem esfoliante por 7 dias.',
    '• Use só o hidratante e o calmante indicados.',
    '• Se descascar, não arranque as casquinhas.',
  ].join('\n'),
  facial: [
    'Cuidados depois do tratamento facial:',
    '• Evite maquiagem por 24 horas.',
    '• Protetor solar FPS 50 todos os dias.',
    '• Não esprema espinhas e não use esfoliante por 5 dias.',
    '• Beba bastante água e mantenha a pele hidratada.',
  ].join('\n'),
  outro: 'Cuidados depois do procedimento:\n• Siga as orientações que conversamos.\n• Qualquer dúvida, me chame por aqui.',
};

export function textoCuidados(nomeCliente: string, procedimento: string, cuidados: string, estetica: string): string {
  return `Oi, ${nomeCliente}! Obrigada pela visita hoje (${procedimento}).\n\n${cuidados}\n\nQualquer coisa diferente, me chame por aqui.\n${estetica}`;
}

export function textoPerguntaPos(nomeCliente: string, procedimento: string, estetica: string): string {
  return `Oi, ${nomeCliente}! Passando para saber como a pele ficou depois da sessão de ${procedimento}. Teve vermelhidão, ardor ou alguma reação? Se puder, me mande uma foto. ${estetica}`;
}

/** Atendimentos de 2 dias atrás (laser, epilação, facial) que ainda não tiveram a pergunta "como ficou?". */
export const DIAS_PERGUNTA_POS = 2;

/* ------------------------------------------------------------------ termos */

export type ModeloTermo = 'led' | 'laser' | 'facial' | 'imagem';

export const MODELOS_TERMO: { k: ModeloTermo; titulo: string }[] = [
  { k: 'led', titulo: 'Termo de consentimento: epilação' },
  { k: 'laser', titulo: 'Termo de consentimento: laser' },
  { k: 'facial', titulo: 'Termo de consentimento: tratamento facial' },
  { k: 'imagem', titulo: 'Autorização de uso de imagem' },
];

export function textoTermo(modelo: ModeloTermo, nome: string, estetica: string): string {
  const base = (proc: string, riscos: string, resultado: string) => [
    `Eu, ${nome}, declaro que fui informada pela ${estetica} sobre o procedimento de ${proc}, como ele é feito, os cuidados antes e depois e o número de sessões estimado.`,
    `Entendi que podem acontecer reações como ${riscos}, que costumam ser passageiras, e que devo avisar a profissional sobre qualquer reação diferente.`,
    `Entendi que ${resultado} e que o resultado varia de pessoa para pessoa.`,
    'Declaro que as informações da minha ficha de saúde são verdadeiras e que vou avisar se algo mudar (remédios, gravidez, sol, doenças).',
    'Comprometo-me a seguir os cuidados recomendados, principalmente a proteção solar.',
    'Autorizo o registro de fotos da área tratada para acompanhar a minha evolução. Essas fotos ficam guardadas com sigilo e não são divulgadas sem a minha autorização separada.',
  ].join('\n\n');
  switch (modelo) {
    case 'led': return base('epilação com luz (LED ou laser)', 'vermelhidão, ardor, inchaço leve, foliculite e, raramente, bolhas ou manchas', 'são necessárias várias sessões para reduzir os pelos e que alterações hormonais podem fazer surgir pelos novos');
    case 'laser': return base('laser na pele', 'vermelhidão, calor, inchaço, descamação, crostinhas e, raramente, manchas', 'a melhora aparece aos poucos, ao longo de semanas, e depende da proteção solar');
    case 'facial': return base('tratamento facial (limpeza, peeling ou outro)', 'vermelhidão, sensibilidade, descamação e espinhas passageiras', 'a melhora depende da frequência das sessões e dos cuidados em casa');
    case 'imagem': return [
      `Eu, ${nome}, autorizo a ${estetica} a usar as fotos e vídeos de antes e depois dos meus procedimentos em redes sociais, site e material de divulgação.`,
      'Meu nome não será divulgado junto com as imagens, a não ser que eu concorde.',
      'Posso cancelar esta autorização quando quiser, por mensagem. Depois disso, as imagens deixam de ser usadas em novas publicações.',
      'Esta autorização é gratuita e não obriga a nenhum pagamento.',
    ].join('\n\n');
  }
}

export function modeloDaCategoria(c: Categoria): ModeloTermo | null {
  return c === 'led' ? 'led' : c === 'laser' ? 'laser' : c === 'facial' ? 'facial' : null;
}
