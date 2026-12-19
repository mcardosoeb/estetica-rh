/**
 * Utilidades das rotas /api: contexto (mundo, banco, agora, login), leitura segura do corpo e respostas de erro.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { Mundo } from '@/lib/tipos';
import { ErroAgenda } from './acoes';
import { ambiente } from './ambiente';
import { bancoDoMundo, bancoDoSistema, type Banco } from './banco';
import { lerConexao } from './google/conexao';
import { registrarErro } from './log';
import { abrirDemo, agoraDoMundo, agoraReal, demoSimulada } from './relogio';
import { COOKIE_MUNDO, COOKIE_SESSAO, lerSessao, opcoesCookieSessao } from './sessao';

export interface Contexto {
  mundo: Mundo;
  db: Banco;
  /** "Agora" do mundo (na demonstração pode ser simulado). */
  agora: number;
  /** E-mail de quem entrou com o Google (null na demonstração aberta). */
  email: string | null;
  simulada: boolean;
}

/** Guarda, durante cada pedido, o mundo usado (vai no cabeçalho X-Mundo para o aparelho separar o cache). */
const pedidoAtual = new AsyncLocalStorage<{ mundo: Mundo | null }>();

function anotarMundo(mundo: Mundo) {
  const reg = pedidoAtual.getStore();
  if (reg) reg.mundo = mundo;
}

/**
 * Descobre o mundo da requisição. Dados reais exigem login com e-mail autorizado.
 * A demonstração fica aberta sem login, a não ser que DEMO_ABERTA=0.
 */
export async function contexto(): Promise<Contexto> {
  const jar = await cookies();
  const agoraR = agoraReal();
  const token = jar.get(COOKIE_SESSAO)?.value;
  const sessao = token ? lerSessao(bancoDoSistema(), token, agoraR) : null;
  if (sessao?.renovada && token) jar.set(COOKIE_SESSAO, token, opcoesCookieSessao());
  const querReal = jar.get(COOKIE_MUNDO)?.value === 'real';
  if (querReal) {
    if (!sessao) throw new ErroAgenda('login', 'Entre com a conta Google para ver a agenda.', 401);
    const db = bancoDoMundo('real');
    anotarMundo('real');
    return { mundo: 'real', db, agora: agoraR, email: sessao.email, simulada: false };
  }
  if (!sessao && !ambiente.demoAberta) throw new ErroAgenda('login', 'Entre com a conta Google para continuar.', 401);
  // com uma conta Google ligada, a demonstração mostra compromissos de verdade: também pede login
  if (!sessao && lerConexao('demo')) throw new ErroAgenda('login', 'Com o Google Agenda conectado, a demonstração também pede login.', 401, { mundo: 'demo' });
  const db = abrirDemo(agoraR);
  anotarMundo('demo');
  return { mundo: 'demo', db, agora: agoraDoMundo(db, 'demo', agoraR), email: sessao?.email ?? null, simulada: demoSimulada(db) };
}

/** Pedidos que mudam dados precisam vir da própria página (proteção contra CSRF). */
export function verificarOrigem(req: Request): void {
  const origem = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origem || !host) throw new ErroAgenda('origem', 'Pedido recusado.', 403);
  let hostOrigem: string;
  try {
    hostOrigem = new URL(origem).host;
  } catch {
    throw new ErroAgenda('origem', 'Pedido recusado.', 403);
  }
  if (hostOrigem !== host) throw new ErroAgenda('origem', 'Pedido recusado.', 403);
}

export async function lerCorpo<T>(req: Request, esquema: z.ZodType<T>): Promise<T> {
  verificarOrigem(req);
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) throw new ErroAgenda('entrada', 'Formato inválido.', 415);
  const tamanho = Number(req.headers.get('content-length') ?? 0);
  if (tamanho > 100_000) throw new ErroAgenda('entrada', 'Pedido grande demais.', 413);
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    throw new ErroAgenda('entrada', 'Formato inválido.');
  }
  return esquema.parse(corpo);
}

const SEM_CACHE = { 'Cache-Control': 'no-store' };

export function json(dados: unknown, status = 200): NextResponse {
  return NextResponse.json(dados, { status, headers: SEM_CACHE });
}

export function respostaDeErro(e: unknown): NextResponse {
  if (e instanceof ErroAgenda) return json({ erro: { codigo: e.codigo, mensagem: e.message, ...e.extra } }, e.status);
  if (e instanceof z.ZodError) return json({ erro: { codigo: 'entrada', mensagem: 'Confira os dados enviados.' } }, 400);
  registrarErro('api', e);
  return json({ erro: { codigo: 'interno', mensagem: 'Algo deu errado do nosso lado. Tente de novo.' } }, 500);
}

/** Envolve o corpo de uma rota: devolve JSON e transforma erros em respostas claras. */
export async function rota(fn: () => Promise<unknown> | unknown, status = 200): Promise<NextResponse> {
  const reg: { mundo: Mundo | null } = { mundo: null };
  return pedidoAtual.run(reg, async () => {
    let resposta: NextResponse;
    try {
      const dados = await fn();
      resposta = dados instanceof Response ? (dados as NextResponse) : json(dados, status);
    } catch (e) {
      resposta = respostaDeErro(e);
    }
    if (reg.mundo) resposta.headers.set('X-Mundo', reg.mundo);
    return resposta;
  });
}
