/** Validação de tudo que chega pelas rotas /api (nada entra no banco sem passar por aqui). */
import { z } from 'zod';
import { dataValida } from '@/lib/tempo';

export const zId = z.string().regex(/^[0-9a-f]{32}$/, 'id inválido');
export const zData = z.string().refine(dataValida, 'data inválida');
export const zMinuto = z.number().int().min(0).max(1439);
/** Horário real pode passar da meia-noite em casos raros (esqueceu de finalizar). */
export const zMinutoReal = z.number().int().min(0).max(2879);
export const zDuracao = z.number().int().min(5).max(600);
export const zDinheiro = z.number().int().min(0).max(10_000_000);
export const zPagamento = z.enum(['pix', 'dinheiro', 'cartao', 'depois']);
const zNome = z.string().trim().min(1, 'Escreva o nome.').max(80);
const zTelefone = z.string().trim().max(30).nullable().optional();
const zObs = z.string().max(300).nullable().optional();

export const esquemaNovaCliente = z.object({ id: zId.optional(), nome: zNome, telefone: zTelefone });

export const esquemaEditarCliente = z.object({
  nome: zNome.optional(),
  telefone: zTelefone,
  observacao: zObs,
  /** Tempo salvo para um procedimento (null = esquecer e voltar à regra automática). */
  tempo: z.object({ chave: z.string().regex(/^[0-9a-f]{32}(\+[0-9a-f]{32}){0,5}$/), minutos: zDuracao.nullable() }).optional(),
});

export const esquemaProcedimento = z.object({
  nome: z.string().trim().min(1, 'Escreva o nome.').max(60),
  preco: zDinheiro,
  tempoMedio: zDuracao,
  ativo: z.boolean().optional(),
  categoria: z.enum(['led', 'laser', 'facial', 'outro']).optional(),
  cuidados: z.string().trim().max(1500).nullable().optional(),
});

export const esquemaNovoAtendimento = z.object({
  id: zId,
  clienteId: zId,
  procedimentos: z.array(zId).min(1).max(6),
  data: zData,
  inicio: zMinuto,
  duracao: zDuracao,
  lembrar: z.boolean().optional(),
  forcar: z.boolean().optional(),
  observacao: zObs,
  googleId: z.string().min(1).max(1024).nullable().optional(),
});

export const esquemaAcao = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('iniciar') }),
  z.object({
    acao: z.literal('finalizar'),
    valor: zDinheiro,
    pagamento: zPagamento,
    realInicio: zMinutoReal.nullable().optional(),
    realFim: zMinutoReal.nullable().optional(),
    lembrarMaisRapido: zDuracao.nullable().optional(),
    atualizarPara: zDuracao.nullable().optional(),
  }),
  z.object({ acao: z.literal('faltou') }),
  z.object({ acao: z.literal('cancelar') }),
  z.object({ acao: z.literal('remarcar'), data: zData, inicio: zMinuto, duracao: zDuracao, forcar: z.boolean().optional(), lembrar: z.boolean().optional() }),
  z.object({ acao: z.literal('corrigir'), realInicio: zMinutoReal, realFim: zMinutoReal }),
  z.object({ acao: z.literal('receber'), pagamento: z.enum(['pix', 'dinheiro', 'cartao']) }),
  z.object({ acao: z.literal('observacao'), observacao: z.string().max(300).nullable() }),
  z.object({ acao: z.literal('desfazer'), token: z.string().min(10).max(100) }),
  /** Atendimento que veio de um compromisso do Google volta a ser só compromisso (o evento dela fica). */
  z.object({ acao: z.literal('desvincular') }),
]);
export type AcaoAtendimento = z.infer<typeof esquemaAcao>;

const zExpDia = z.object({
  abre: zMinuto,
  fecha: z.number().int().min(1).max(1440),
  almoco: z.tuple([zMinuto, z.number().int().min(1).max(1440)]).nullable(),
}).refine(d => d.fecha > d.abre && (!d.almoco || (d.almoco[1] > d.almoco[0] && d.almoco[0] >= d.abre && d.almoco[1] <= d.fecha)), 'Confira os horários.');

export const esquemaAjustes = z.object({
  expediente: z.record(z.enum(['0', '1', '2', '3', '4', '5', '6']), zExpDia.nullable()).optional(),
  intervaloEntre: z.number().int().min(0).max(60).optional(),
});

export const esquemaDiaEspecial = z.object({
  data: zData,
  folga: z.boolean(),
  abre: zMinuto.nullable().optional(),
  fecha: z.number().int().min(1).max(1440).nullable().optional(),
  almoco: z.tuple([zMinuto, z.number().int().min(1).max(1440)]).nullable().optional(),
  rotulo: z.string().trim().max(40).nullable().optional(),
}).refine(d => d.folga || (d.abre != null && d.fecha != null && d.fecha > d.abre), 'Confira os horários.');

export const esquemaMundo = z.object({ mundo: z.enum(['demo', 'real']) });
export const esquemaReiniciar = z.object({ tipo: z.enum(['comum', 'led']) });

/** Agendamento pela própria cliente, na página pública. */
export const esquemaAgendarPublico = z.object({
  procedimentos: z.array(zId).min(1).max(4),
  data: zData,
  inicio: zMinuto,
  nome: zNome,
  telefone: z.string().trim().min(8).max(30),
  observacao: z.string().trim().max(200).optional(),
  /** campo escondido: gente não preenche, robô sim */
  site: z.string().max(200).optional(),
});

export const esquemaLinkAjustes = z.object({
  ativo: z.boolean().optional(),
  antecedencia: z.number().int().min(0).max(2880).optional(),
  dias: z.number().int().min(1).max(90).optional(),
  whatsapp: z.string().trim().max(30).nullable().optional(),
  endereco: z.string().trim().max(160).nullable().optional(),
  /** procedimentos que não aparecem no link */
  ocultos: z.array(zId).max(200).optional(),
});

/* ------------------------------------------------------------------ evolução da cliente */
const zTextoCurto = z.string().trim().max(120).nullable().optional();
const zCategoria = z.enum(['led', 'laser', 'facial', 'outro']);
const zArea = z.string().regex(/^[a-z_]{2,20}$/);

export const zFicha = z.object({
  respostas: z.record(z.string().regex(/^[a-z_]{2,30}$/), z.object({ sim: z.boolean(), detalhe: z.string().max(200).nullable().optional() })),
  fototipo: z.number().int().min(1).max(6).nullable(),
  tipoPele: z.string().trim().max(30).nullable(),
  peloCor: z.string().trim().max(30).nullable(),
  peloEspessura: z.string().trim().max(30).nullable(),
});

const zParametros = z.object({
  energia: zTextoCurto, ponteira: zTextoCurto, passadas: z.number().int().min(0).max(50).nullable().optional(), outros: z.string().trim().max(200).nullable().optional(),
}).nullable();

const zNotasPele = z.record(z.enum(['manchas', 'acne', 'poros', 'linhas', 'oleosidade', 'flacidez', 'sensibilidade']), z.number().int().min(0).max(5));

export const esquemaEvolucao = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('ficha'), clienteId: zId, ficha: zFicha }),
  z.object({ acao: z.literal('conferir_ficha'), clienteId: zId }),
  z.object({ acao: z.literal('convite'), clienteId: zId }),
  z.object({ acao: z.literal('checagem'), atendimentoId: zId, mudou: z.boolean(), texto: z.string().max(300).nullable().optional() }),
  z.object({
    acao: z.literal('registros'), atendimentoId: zId,
    itens: z.array(z.object({
      area: zArea, parametros: zParametros, reacoes: z.array(z.string().regex(/^[a-z]{2,20}$/)).max(10),
      dor: z.number().int().min(0).max(10).nullable(), reducao: z.number().int().min(0).max(100).nullable(), nota: z.string().max(300).nullable(),
    })).max(12),
  }),
  z.object({
    acao: z.literal('plano'), id: zId.optional(), clienteId: zId, area: zArea, categoria: zCategoria,
    total: z.number().int().min(1).max(60), intervaloDias: z.number().int().min(1).max(365), feitasAntes: z.number().int().min(0).max(60),
    meta: z.string().trim().max(200).nullable(), ativo: z.boolean().optional(),
  }),
  z.object({ acao: z.literal('apagar_plano'), id: zId }),
  z.object({ acao: z.literal('avaliacao'), id: zId.optional(), clienteId: zId, data: zData, notas: zNotasPele, nota: z.string().trim().max(300).nullable() }),
  z.object({ acao: z.literal('apagar_avaliacao'), id: zId }),
  z.object({ acao: z.literal('termo'), clienteId: zId, modelo: z.enum(['led', 'laser', 'facial', 'imagem']), assinatura: z.string().regex(/^[A-Za-z0-9+/=]+$/).max(100_000) }),
  z.object({ acao: z.literal('revogar_termo'), id: zId }),
  z.object({ acao: z.literal('pos_perguntado'), atendimentoId: zId }),
  z.object({ acao: z.literal('area_foto'), id: zId, area: zArea }),
  z.object({ acao: z.literal('apagar_foto'), id: zId }),
]);
export type AcaoEvolucao = z.infer<typeof esquemaEvolucao>;

export const esquemaFichaPublica = z.object({ ficha: zFicha, site: z.string().max(200).optional() });

export { zCategoria };
