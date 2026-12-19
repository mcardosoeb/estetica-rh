'use client';
/**
 * Conversa com o servidor. As leituras ficam numa memória compartilhada entre as telas
 * (duas telas pedindo a mesma coisa fazem um pedido só) e também guardadas no aparelho,
 * para mostrar a última agenda quando a internet cair. Mudanças exigem conexão.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';

export class ErroApi extends Error {
  constructor(public codigo: string, mensagem: string, public status: number, public extra: Record<string, unknown> = {}) {
    super(mensagem);
  }
}

type Metodo = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/* ------------------------------------------------------------------ mundo e cache no aparelho */

const PREFIXO = 'encaixe:v1:';
const CHAVE_MUNDO = 'encaixe:mundo';
let mundoAtual: string | null = null;

/** Último mundo informado pelo servidor (demo ou real); separa o cache dos dois. */
function mundoConhecido(): string {
  if (mundoAtual) return mundoAtual;
  try {
    mundoAtual = localStorage.getItem(CHAVE_MUNDO) ?? 'demo';
  } catch {
    mundoAtual = 'demo';
  }
  return mundoAtual;
}

function anotarMundo(r: Response): string {
  const m = r.headers.get('x-mundo');
  if (m && m !== mundoConhecido()) {
    mundoAtual = m;
    try {
      localStorage.setItem(CHAVE_MUNDO, m);
    } catch {
      /* nada */
    }
  }
  return m ?? mundoConhecido();
}

function lerCache(url: string): { dados: unknown; quando: number } | null {
  try {
    const bruto = localStorage.getItem(`${PREFIXO}${mundoConhecido()}:${url}`);
    return bruto ? (JSON.parse(bruto) as { dados: unknown; quando: number }) : null;
  } catch {
    return null;
  }
}

function gravarCache(mundo: string, url: string, dados: unknown) {
  try {
    localStorage.setItem(`${PREFIXO}${mundo}:${url}`, JSON.stringify({ dados, quando: Date.now() }));
  } catch {
    // aparelho sem espaço: segue sem cache
  }
}

/* ------------------------------------------------------------------ pedidos */

async function pedirComMundo<T>(url: string, opcoes: { metodo?: Metodo; corpo?: unknown; sinal?: AbortSignal } = {}): Promise<{ dados: T; mundo: string }> {
  let r: Response;
  try {
    r = await fetch(url, {
      method: opcoes.metodo ?? 'GET',
      headers: opcoes.corpo !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
      signal: opcoes.sinal,
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ErroApi('sem_rede', 'Sem conexão com a internet.', 0);
  }
  const mundo = anotarMundo(r);
  const dados = await r.json().catch(() => null);
  if (!r.ok) {
    const er = (dados?.erro ?? {}) as { codigo?: string; mensagem?: string };
    throw new ErroApi(er.codigo ?? 'erro', er.mensagem ?? 'Algo deu errado. Tente de novo.', r.status, dados?.erro ?? {});
  }
  return { dados: dados as T, mundo };
}

export async function pedir<T>(url: string, opcoes: { metodo?: Metodo; corpo?: unknown; sinal?: AbortSignal } = {}): Promise<T> {
  return (await pedirComMundo<T>(url, opcoes)).dados;
}

/* ------------------------------------------------------------------ memória compartilhada das leituras */

interface Entrada {
  dados: unknown;
  erro: ErroApi | null;
  carregando: boolean;
  doCache: boolean;
  quando: number | null;
}

const VAZIA: Entrada = { dados: null, erro: null, carregando: false, doCache: false, quando: null };
const CARREGANDO: Entrada = { ...VAZIA, carregando: true };

const loja = new Map<string, Entrada>();
const ultimoPedido = new Map<string, number>();
const emVoo = new Set<string>();
const emUso = new Map<string, number>();
const ouvintes = new Set<() => void>();
let sequencia = 0;

function publicar(url: string, e: Entrada) {
  loja.set(url, e);
  for (const f of ouvintes) f();
}

function assinar(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}

async function buscar(url: string) {
  const n = ++sequencia;
  ultimoPedido.set(url, n);
  emVoo.add(url);
  try {
    const { dados, mundo } = await pedirComMundo(url);
    if (ultimoPedido.get(url) !== n) return;
    gravarCache(mundo, url, dados);
    publicar(url, { dados, erro: null, carregando: false, doCache: false, quando: Date.now() });
  } catch (e) {
    if (ultimoPedido.get(url) !== n || (e as Error).name === 'AbortError') return;
    const erro = e instanceof ErroApi ? e : new ErroApi('erro', 'Algo deu errado.', 0);
    const antes = loja.get(url);
    if (erro.codigo === 'sem_rede') {
      if (antes?.dados != null) return publicar(url, { ...antes, erro, carregando: false, doCache: true });
      const cache = lerCache(url);
      return publicar(url, cache ? { dados: cache.dados, erro, carregando: false, doCache: true, quando: cache.quando } : { ...VAZIA, erro });
    }
    // falha do servidor: mantém o que já estava na tela
    if (erro.status >= 500 && antes?.dados != null) return publicar(url, { ...antes, erro, carregando: false });
    publicar(url, { ...VAZIA, erro });
  } finally {
    if (ultimoPedido.get(url) === n) emVoo.delete(url);
  }
}

function buscarTodasEmUso(): Promise<void> {
  return Promise.all([...emUso.keys()].map(buscar)).then(() => undefined);
}

let ouvindoAparelho = false;
function ouvirAparelho() {
  if (ouvindoAparelho) return;
  ouvindoAparelho = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void buscarTodasEmUso();
  });
  window.addEventListener('online', () => void buscarTodasEmUso());
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void buscarTodasEmUso();
  }, 60000);
}

/** Depois de qualquer mudança: todas as telas abertas buscam de novo. */
export function atualizarDados(): Promise<void> {
  return buscarTodasEmUso();
}

/** Apaga o que foi guardado (troca de mundo, saída). */
export function limparCache() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIXO)) localStorage.removeItem(k);
  } catch {
    /* nada */
  }
  loja.clear();
  for (const f of ouvintes) f();
  void buscarTodasEmUso();
}

export interface Dados<T> {
  dados: T | null;
  erro: ErroApi | null;
  carregando: boolean;
  /** Os dados mostrados vieram do aparelho (sem internet). */
  doCache: boolean;
  quando: number | null;
  recarregar: () => Promise<void>;
}

/** Busca uma URL; atualiza depois de mudanças, ao voltar para o app e a cada minuto com a tela aberta. */
export function useDados<T>(url: string | null): Dados<T> {
  const entrada = useSyncExternalStore(
    assinar,
    () => (url ? (loja.get(url) ?? CARREGANDO) : VAZIA),
    () => (url ? CARREGANDO : VAZIA),
  );

  useEffect(() => {
    if (!url) return;
    ouvirAparelho();
    emUso.set(url, (emUso.get(url) ?? 0) + 1);
    if (!emVoo.has(url)) void buscar(url);
    return () => {
      const n = (emUso.get(url) ?? 1) - 1;
      if (n <= 0) emUso.delete(url);
      else emUso.set(url, n);
    };
  }, [url]);

  const recarregar = useCallback(() => (url ? buscar(url) : Promise.resolve()), [url]);

  return { ...(entrada as Omit<Dados<T>, 'recarregar'>), recarregar };
}
