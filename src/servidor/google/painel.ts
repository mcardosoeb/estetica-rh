/**
 * O que a seção "Google Agenda" dos Ajustes faz: listar e escolher a agenda, sincronizar agora e desconectar.
 */
import { ErroAgenda } from '../acoes';
import type { Contexto } from '../api';
import { googleConfigurado } from '../ambiente';
import { bancoDoSistema } from '../banco';
import { registrar } from '../log';
import { clienteHttp, ErroGoogle, ErroReconectar, type AgendaGoogle } from './api';
import { estadoGoogle, lerConexao } from './conexao';
import { aposDesconectar, escolherAgenda } from './escolha';
import { desconectar, marcarReconectar, provedorDeToken } from './oauth';
import { esperarRodada, sincronizarAgora, sincronizando } from './sincronizar';

function conexaoOuErro(ctx: Contexto) {
  if (!googleConfigurado()) throw new ErroAgenda('google', 'O Google ainda não foi configurado no servidor.', 409);
  const c = lerConexao(ctx.mundo);
  if (!c) throw new ErroAgenda('google', 'Conecte o Google Agenda primeiro.', 409);
  if (c.estado === 'reconectar') throw new ErroAgenda('reconectar', 'A autorização do Google venceu. Conecte de novo.', 409);
  return c;
}

async function agendasDonas(ctx: Contexto): Promise<AgendaGoogle[]> {
  try {
    const todas = await clienteHttp(provedorDeToken(ctx.mundo)).listarAgendas();
    return todas.filter(a => a.dona).sort((a, b) => Number(b.principal) - Number(a.principal) || a.nome.localeCompare(b.nome, 'pt-BR'));
  } catch (e) {
    if (e instanceof ErroReconectar) {
      marcarReconectar(ctx.mundo);
      throw new ErroAgenda('reconectar', 'A autorização do Google venceu. Conecte de novo.', 409);
    }
    if (e instanceof ErroGoogle) throw new ErroAgenda('google', 'O Google não respondeu. Tente de novo.', 502);
    throw e;
  }
}

export async function listarAgendasDoMundo(ctx: Contexto) {
  const c = conexaoOuErro(ctx);
  return { agendas: await agendasDonas(ctx), atual: c.calendario_id };
}

export async function escolherAgendaDoMundo(ctx: Contexto, id: string) {
  conexaoOuErro(ctx);
  const agenda = (await agendasDonas(ctx)).find(a => a.id === id);
  if (!agenda) throw new ErroAgenda('agenda', 'Essa agenda não está disponível. Escolha uma em que você é dona.', 400);
  await esperarRodada(ctx.mundo);
  escolherAgenda(bancoDoSistema(), ctx.db, ctx.mundo, { id: agenda.id, nome: agenda.nome }, ctx.agora);
  registrar('google:agenda', { mundo: ctx.mundo });
  void sincronizarAgora(ctx.mundo);
  return { google: { ...estadoGoogle(ctx.mundo, ctx.db), sincronizando: true } };
}

export async function sincronizarDoMundo(ctx: Contexto) {
  const c = conexaoOuErro(ctx);
  if (!c.calendario_id) throw new ErroAgenda('agenda', 'Escolha a agenda primeiro.', 409);
  const resultado = await sincronizarAgora(ctx.mundo);
  return { resultado, google: { ...estadoGoogle(ctx.mundo, ctx.db), sincronizando: sincronizando(ctx.mundo) } };
}

export async function desconectarDoMundo(ctx: Contexto) {
  const c = lerConexao(ctx.mundo);
  if (!c) return { ok: true };
  await esperarRodada(ctx.mundo);
  await desconectar(ctx.mundo, bancoDoSistema());
  aposDesconectar(ctx.db, c.calendario_id);
  registrar('google:desconectado', { mundo: ctx.mundo });
  return { ok: true };
}
