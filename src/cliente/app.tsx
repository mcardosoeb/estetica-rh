'use client';
/**
 * Estado do aplicativo no aparelho: mundo (demonstração ou real), relógio, folhas abertas,
 * avisos com Desfazer, conexão e o rascunho da marcação (que continua de onde parou).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CompromissoDTO, EstadoDTO, PerguntaPosDTO } from '@/lib/tipos';
import type { ModeloTermo } from '@/lib/evolucao';
import { atualizarDados, ErroApi, useDados } from './api';
import { useRascunho, type Rascunho } from './rascunho';

export type EstadoApp = EstadoDTO & {
  tipoDemo: 'comum' | 'led' | null;
  demoAberta: boolean;
  /** Horários marcados pelas clientes no link que ela ainda não viu. */
  perguntasPos?: PerguntaPosDTO[];
  novosLink?: { id: string; cliente: string; data: string; inicio: number; rotulo: string; procedimentos: string; marcadoEm: string }[];
};

export interface AcaoAviso {
  rotulo: string;
  forte?: boolean;
  fazer: () => void;
}

export interface Aviso {
  id: number;
  texto: string;
  acoes?: AcaoAviso[];
  erro?: boolean;
}

export type Folha =
  | { tipo: 'detalhe'; id: string }
  | { tipo: 'finalizar'; id: string; iniciarDepois?: string | null }
  | { tipo: 'compromisso'; compromisso: CompromissoDTO; data: string }
  | { tipo: 'marcar' }
  | { tipo: 'procedimento'; id: string | null }
  | { tipo: 'editar-cliente'; id: string }
  | { tipo: 'nova-cliente' }
  | { tipo: 'pendentes' }
  // evolução da cliente
  | { tipo: 'ficha'; clienteId: string; voltar?: Folha }
  | { tipo: 'sessao'; atendimentoId: string; voltar?: Folha }
  | { tipo: 'camera'; clienteId: string; atendimentoId?: string | null; area?: string | null; voltar?: Folha }
  | { tipo: 'foto'; clienteId: string; fotoId: string }
  | { tipo: 'comparar'; clienteId: string; area?: string | null }
  | { tipo: 'avaliacao'; clienteId: string; id?: string | null }
  | { tipo: 'plano'; clienteId: string; id?: string | null; area?: string | null }
  | { tipo: 'termo'; clienteId: string; modelo?: ModeloTermo | null; voltar?: Folha }
  | { tipo: 'ver-termo'; id: string };

interface Contexto {
  estado: EstadoApp | null;
  erroEstado: ErroApi | null;
  /** Diferença entre o relógio do mundo e o do aparelho (a demonstração pode ter horário simulado). */
  deslocamento: number;
  online: boolean;
  aviso: Aviso | null;
  avisar: (a: Omit<Aviso, 'id'>) => void;
  fecharAviso: () => void;
  folha: Folha | null;
  abrir: (f: Folha) => void;
  fechar: () => void;
  rascunho: Rascunho | null;
  setRascunho: (r: Rascunho | null | ((r: Rascunho | null) => Rascunho | null)) => void;
  recarregarEstado: () => Promise<void>;
  /** Executa uma mudança: exige conexão, mostra o erro em linguagem simples e atualiza as telas. */
  mudar: <T>(fn: () => Promise<T>, opcoes?: { tratar?: (e: ErroApi) => boolean }) => Promise<T | null>;
}

const Ctx = createContext<Contexto | null>(null);

export function useApp(): Contexto {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp fora do Aplicativo');
  return c;
}

function assinarConexao(f: () => void) {
  window.addEventListener('online', f);
  window.addEventListener('offline', f);
  return () => {
    window.removeEventListener('online', f);
    window.removeEventListener('offline', f);
  };
}

export function Aplicativo({ children }: { children: React.ReactNode }) {
  const { dados, erro, quando, recarregar: recarregarEstado } = useDados<EstadoApp>('/api/estado');
  const estado = erro?.codigo === 'login' ? null : dados;
  // diferença entre o relógio do servidor (ou o horário simulado da demonstração) e o do aparelho
  const deslocamento = dados && quando ? dados.agora - quando : 0;
  const online = useSyncExternalStore(assinarConexao, () => navigator.onLine, () => true);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [folha, setFolha] = useState<Folha | null>(null);
  const [rascunho, setRascunho] = useRascunho();
  const timerAviso = useRef<number | undefined>(undefined);
  const idAviso = useRef(0);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

  // a sincronização com o Google trouxe ou levou algo: busca as telas de novo
  const mudouGoogle = estado?.google.mudou ?? null;
  const ultimaMudanca = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (ultimaMudanca.current !== undefined && ultimaMudanca.current !== mudouGoogle) void atualizarDados();
    ultimaMudanca.current = mudouGoogle;
  }, [mudouGoogle]);

  // enquanto o servidor sincroniza, pergunta de novo em instantes (o resultado aparece sem esperar o próximo minuto)
  const sincronizandoGoogle = !!estado?.google.sincronizando;
  useEffect(() => {
    if (!sincronizandoGoogle) return;
    const t = window.setTimeout(() => void recarregarEstado(), 2500);
    return () => window.clearTimeout(t);
  }, [sincronizandoGoogle, quando, recarregarEstado]);

  const fecharAviso = useCallback(() => {
    window.clearTimeout(timerAviso.current);
    setAviso(null);
  }, []);

  const avisar = useCallback((a: Omit<Aviso, 'id'>) => {
    window.clearTimeout(timerAviso.current);
    setAviso({ ...a, id: ++idAviso.current });
    timerAviso.current = window.setTimeout(() => setAviso(null), a.acoes?.length ? 10000 : 6000);
  }, []);

  const mudar = useCallback(async <T,>(fn: () => Promise<T>, opcoes: { tratar?: (e: ErroApi) => boolean } = {}): Promise<T | null> => {
    if (!navigator.onLine) {
      avisar({ texto: 'Sem internet. Para marcar ou mudar algo, precisa de conexão.', erro: true });
      return null;
    }
    try {
      const r = await fn();
      void atualizarDados();
      return r;
    } catch (e) {
      const erro = e instanceof ErroApi ? e : new ErroApi('erro', 'Algo deu errado. Tente de novo.', 0);
      if (opcoes.tratar?.(erro)) return null;
      avisar({ texto: erro.message, erro: true });
      void atualizarDados();
      return null;
    }
  }, [avisar]);

  const abrir = useCallback((f: Folha) => setFolha(f), []);
  const fechar = useCallback(() => setFolha(null), []);

  const erroEstado = erro;
  const valor = useMemo<Contexto>(() => ({
    estado, erroEstado, deslocamento, online, aviso, avisar, fecharAviso, folha, abrir, fechar,
    rascunho, setRascunho, recarregarEstado, mudar,
  }), [estado, erroEstado, deslocamento, online, aviso, avisar, fecharAviso, folha, abrir, fechar, rascunho, setRascunho, recarregarEstado, mudar]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/** Relógio do mundo (atualiza a cada 15 s e ao voltar para o app): move a linha do agora e o medidor do atendimento. */
export function useAgora(passo = 15000): number {
  const { deslocamento } = useApp();
  const [relogio, setRelogio] = useState(() => Date.now());
  useEffect(() => {
    const tique = () => setRelogio(Date.now());
    const t = window.setInterval(tique, passo);
    const visivel = () => {
      if (document.visibilityState === 'visible') tique();
    };
    document.addEventListener('visibilitychange', visivel);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', visivel);
    };
  }, [passo]);
  return relogio + deslocamento;
}
