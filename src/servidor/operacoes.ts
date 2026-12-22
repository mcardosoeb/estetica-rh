/**
 * O que cada rota da API faz, sem HTTP no meio (assim dá para testar direto).
 */
import { perguntasPos } from './evolucao';
import type { PerguntaPosDTO } from '@/lib/tipos';
import { APP } from '@/lib/config';
import { deLocal, inicioSemana, isoDe, msDe, paraLocal, somarDias, type DataLocal } from '@/lib/tempo';
import type { AtendimentoDTO, ContagemMesDTO, DiaDTO, DiaLivreDTO, EstadoDTO, MesDTO, SemanaDTO } from '@/lib/tipos';
import {
  cancelar, corrigirHorarios, criarAtendimento, desfazerMarcacao, editarObservacao, ErroAgenda, faltou, finalizar, iniciar,
  previaFim, receber, remarcar, restaurar, type Conflito, type Foto,
} from './acoes';
import { diaLivre, montarDia, obterAtendimento, proximosDiasLivres } from './agenda';
import type { Contexto } from './api';
import { ambiente } from './ambiente';
import { estadoGoogle } from './google/conexao';
import { sincronizaComGoogle } from './google/fila';
import { sincronizando, sincronizarSePreciso } from './google/sincronizar';
import { tokenAleatorio } from './ids';
import { marcarVistos, novosPeloLink, type NovoPeloLinkDTO } from './publico';
import { tipoDemo } from './relogio';
import type { AcaoAtendimento, esquemaNovoAtendimento } from './validacao';
import type { z } from 'zod';

/* ------------------------------------------------------------------ estado geral */

export function estado(ctx: Contexto): EstadoDTO & { tipoDemo: 'comum' | 'led' | null; demoAberta: boolean; novosLink: NovoPeloLinkDTO[]; perguntasPos: PerguntaPosDTO[] } {
  // abrir ou voltar para o app (e a cada minuto com ele aberto) também sincroniza com o Google
  sincronizarSePreciso(ctx.mundo);
  const avisos = ctx.db.prepare('SELECT id, texto FROM avisos WHERE lido = 0 ORDER BY id DESC LIMIT 5').all() as { id: number; texto: string }[];
  return {
    mundo: ctx.mundo,
    nomeApp: APP.nome,
    usuario: ctx.email,
    demoSimulada: ctx.simulada,
    google: { ...estadoGoogle(ctx.mundo, ctx.db), sincronizando: sincronizando(ctx.mundo) },
    agora: ctx.agora,
    avisos,
    tipoDemo: ctx.mundo === 'demo' ? tipoDemo(ctx.db) : null,
    demoAberta: ambiente.demoAberta,
    novosLink: novosPeloLink(ctx.db, ctx.agora),
    perguntasPos: perguntasPos(ctx.db, ctx.agora),
  };
}

export function dia(ctx: Contexto, data?: DataLocal | null) {
  return montarDia(ctx.db, data ?? paraLocal(ctx.agora).data, ctx.agora);
}

export function semana(ctx: Contexto, inicio?: DataLocal | null): SemanaDTO {
  const hoje = paraLocal(ctx.agora).data;
  const seg = inicioSemana(inicio ?? hoje);
  return { inicio: seg, hoje, agora: ctx.agora, dias: Array.from({ length: 7 }, (_, i) => montarDia(ctx.db, somarDias(seg, i), ctx.agora)) };
}

export function mes(ctx: Contexto, ref?: DataLocal | null): MesDTO {
  const hoje = paraLocal(ctx.agora).data;
  const primeiro = `${(ref ?? hoje).slice(0, 7)}-01`;
  const inicio = inicioSemana(primeiro);
  const ultimo = somarDias(`${somarDias(primeiro, 32).slice(0, 7)}-01`, -1);
  const fim = somarDias(inicioSemana(ultimo), 6);
  const dias: DiaDTO[] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(montarDia(ctx.db, d, ctx.agora));
  return { mes: primeiro, inicio, hoje, agora: ctx.agora, dias };
}

/** Quantos atendimentos há em cada dia do mês (para o calendário pequeno do painel). Cancelados não contam. */
export function contagemMes(ctx: Contexto, ref?: DataLocal | null): ContagemMesDTO {
  const hoje = paraLocal(ctx.agora).data;
  const mes = `${(ref ?? hoje).slice(0, 7)}-01`;
  const proximo = `${somarDias(mes, 32).slice(0, 7)}-01`;
  const linhas = ctx.db.prepare(`SELECT inicio FROM atendimentos WHERE status != 'cancelado' AND inicio >= ? AND inicio < ?`)
    .all(isoDe(deLocal(mes, 0)), isoDe(deLocal(proximo, 0))) as { inicio: string }[];
  const por: Record<string, number> = {};
  for (const l of linhas) {
    const d = paraLocal(msDe(l.inicio)).data;
    por[d] = (por[d] ?? 0) + 1;
  }
  return { mes, hoje, dias: por };
}

export function horarios(ctx: Contexto, o: { dias?: number; ignorar?: string | null; aPartir?: DataLocal | null; data?: DataLocal | null }): { dias: DiaLivreDTO[] } {
  if (o.data) return { dias: [diaLivre(ctx.db, ctx.agora, o.data, { ignorar: o.ignorar })] };
  return { dias: proximosDiasLivres(ctx.db, ctx.agora, Math.min(Math.max(o.dias ?? 7, 1), 21), { ignorar: o.ignorar, aPartir: o.aPartir ?? undefined }) };
}

/* ------------------------------------------------------------------ desfazer */

type Desfazer = { tipo: 'marcacao' } | { tipo: 'foto'; foto: Foto };

function guardarDesfazer(ctx: Contexto, atendimentoId: string, d: Desfazer): string {
  const token = tokenAleatorio(18);
  ctx.db.prepare('INSERT INTO desfazer (token, atendimento_id, dados, criado_em) VALUES (?, ?, ?, ?)').run(token, atendimentoId, JSON.stringify(d), isoDe(ctx.agora));
  ctx.db.prepare('DELETE FROM desfazer WHERE criado_em < ?').run(isoDe(ctx.agora - 86400000));
  return token;
}

function aplicarDesfazer(ctx: Contexto, id: string, token: string): void {
  const r = ctx.db.prepare('SELECT dados FROM desfazer WHERE token = ? AND atendimento_id = ?').get(token, id) as { dados: string } | undefined;
  if (!r) throw new ErroAgenda('desfazer', 'Não dá mais para desfazer essa mudança.', 410);
  ctx.db.prepare('DELETE FROM desfazer WHERE token = ?').run(token);
  const d = JSON.parse(r.dados) as Desfazer;
  if (d.tipo === 'marcacao') desfazerMarcacao(ctx.db, id, ctx.agora);
  else restaurar(ctx.db, id, d.foto, ctx.agora, sincronizaComGoogle(ctx.mundo));
}

/* ------------------------------------------------------------------ marcar e agir */

export interface RespostaAtendimento {
  atendimento: AtendimentoDTO | null;
  conflitos: Conflito[];
  desfazer: string | null;
}

export function marcar(ctx: Contexto, e: z.infer<typeof esquemaNovoAtendimento>): RespostaAtendimento {
  const r = criarAtendimento(ctx.db, ctx.mundo, e, ctx.agora);
  if (r.conflitos.length && !r.atendimento) return { atendimento: null, conflitos: r.conflitos, desfazer: null };
  return { atendimento: r.atendimento, conflitos: r.conflitos, desfazer: r.repetido ? null : guardarDesfazer(ctx, e.id, { tipo: 'marcacao' }) };
}

export function agir(ctx: Contexto, id: string, a: AcaoAtendimento): RespostaAtendimento {
  const db = ctx.db;
  let foto: Foto | null = null;
  switch (a.acao) {
    case 'iniciar': foto = iniciar(db, id, ctx.agora); break;
    case 'finalizar': foto = finalizar(db, id, a, ctx.agora); break;
    case 'faltou': foto = faltou(db, id, ctx.agora); break;
    case 'cancelar': foto = cancelar(db, id, ctx.agora); break;
    case 'remarcar': {
      const r = remarcar(db, id, a, ctx.agora);
      if (r.conflitos.length) return { atendimento: obterAtendimento(db, id), conflitos: r.conflitos, desfazer: null };
      foto = r.antes;
      break;
    }
    case 'corrigir': foto = corrigirHorarios(db, id, a.realInicio, a.realFim, ctx.agora); break;
    case 'receber': foto = receber(db, id, a.pagamento, ctx.agora); break;
    case 'observacao': editarObservacao(db, id, a.observacao, ctx.agora); break;
    case 'desfazer': aplicarDesfazer(ctx, id, a.token); break;
    case 'desvincular': {
      const at = obterAtendimento(db, id);
      if (!at?.convertido) throw new ErroAgenda('status', 'Esse atendimento não veio do Google Agenda.', 409);
      desfazerMarcacao(db, id, ctx.agora);
      return { atendimento: null, conflitos: [], desfazer: null };
    }
  }
  return { atendimento: obterAtendimento(db, id), conflitos: [], desfazer: foto ? guardarDesfazer(ctx, id, { tipo: 'foto', foto }) : null };
}

export function detalhe(ctx: Contexto, id: string, o: { realInicio?: number | null; realFim?: number | null } = {}) {
  const atendimento = obterAtendimento(ctx.db, id);
  if (!atendimento) throw new ErroAgenda('nao_encontrado', 'Esse atendimento não existe mais.', 404);
  // abriu o card de um horário marcado pelo link: já viu
  if (atendimento.origem === 'link') marcarVistos(ctx.db, [id]);
  const podeFinalizar = ['marcado', 'em_atendimento', 'faltou'].includes(atendimento.status);
  return { atendimento, previa: podeFinalizar ? previaFim(ctx.db, id, ctx.agora, o.realInicio, o.realFim) : null };
}
