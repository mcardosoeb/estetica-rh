/** Contexto das rotas públicas (sem login): só o banco do mundo pedido, nada de sessão. */
import type { Mundo } from '@/lib/tipos';
import { ErroAgenda } from './acoes';
import { ambiente } from './ambiente';
import { bancoDoMundo, type Banco } from './banco';
import { abrirDemo, agoraDoMundo, agoraReal } from './relogio';

export async function contextoPublico(rotaCtx: { params: Promise<{ mundo: string }> }): Promise<{ mundo: Mundo; db: Banco; agora: number }> {
  const { mundo } = await rotaCtx.params;
  const agoraR = agoraReal();
  if (mundo === 'real') return { mundo: 'real', db: bancoDoMundo('real'), agora: agoraR };
  if (mundo === 'demo' && ambiente.demoAberta) {
    const db = abrirDemo(agoraR);
    return { mundo: 'demo', db, agora: agoraDoMundo(db, 'demo', agoraR) };
  }
  throw new ErroAgenda('nao_encontrado', 'Página não encontrada.', 404);
}

/** Limite simples por endereço: poucos agendamentos em pouco tempo (contra robôs). Fica na memória do servidor. */
const tentativas = new Map<string, number[]>();
export function limitarPorEndereco(req: Request, maximo = 6, janelaMs = 10 * 60_000, grupo = 'agendar'): void {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';
  const agora = Date.now();
  const chave = `${grupo}:${ip}`;
  const lista = (tentativas.get(chave) ?? []).filter(t => agora - t < janelaMs);
  if (lista.length >= maximo) throw new ErroAgenda('limite', 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.', 429);
  lista.push(agora);
  tentativas.set(chave, lista);
  if (tentativas.size > 5000) tentativas.clear();
}
