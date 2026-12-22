'use client';
/** Ações sobre atendimentos com o aviso certo e o Desfazer. */
import { useCallback } from 'react';
import { reais } from '@/lib/dinheiro';
import { hh } from '@/lib/tempo';
import { fraseDoPagamento, primeiroNome } from '@/lib/texto';
import type { AtendimentoDTO, Pagamento } from '@/lib/tipos';
import { pedir } from './api';
import { useApp, type AcaoAviso } from './app';

export interface RespostaAtendimento {
  atendimento: AtendimentoDTO | null;
  conflitos: { quem: string; inicio: number; fim: number }[];
  desfazer: string | null;
}

export interface DadosFinalizar {
  valor: number;
  pagamento: Pagamento;
  realInicio?: number | null;
  realFim?: number | null;
  lembrarMaisRapido?: number | null;
  atualizarPara?: number | null;
}

type Alvo = Pick<AtendimentoDTO, 'id' | 'cliente'>;

const agir = (id: string, corpo: unknown) => pedir<RespostaAtendimento>(`/api/atendimentos/${id}`, { metodo: 'PATCH', corpo });

export function useAcoes() {
  const { mudar, avisar, abrir, fechar } = useApp();

  const desfazer = useCallback(async (id: string, token: string | null, texto = 'Desfeito.') => {
    if (!token) return;
    const r = await mudar(() => agir(id, { acao: 'desfazer', token }));
    if (r) avisar({ texto });
  }, [mudar, avisar]);

  const iniciar = useCallback(async (a: Alvo) => {
    let outro: string | null = null;
    const r = await mudar(() => agir(a.id, { acao: 'iniciar' }), {
      tratar: e => {
        if (e.codigo === 'outro_em_atendimento' && typeof e.extra.outroId === 'string') { outro = e.extra.outroId; return true; }
        return false;
      },
    });
    if (outro) {
      // primeiro finaliza quem está em atendimento; depois começa esta
      abrir({ tipo: 'finalizar', id: outro, iniciarDepois: a.id });
      return;
    }
    if (!r?.atendimento) return;
    fechar();
    const desde = r.atendimento.realInicio != null ? hh(r.atendimento.realInicio) : 'agora';
    avisar({ texto: `${primeiroNome(a.cliente)} em atendimento desde ${desde}.`, acoes: [{ rotulo: 'Desfazer', fazer: () => void desfazer(a.id, r.desfazer) }] });
  }, [mudar, abrir, fechar, avisar, desfazer]);

  const finalizar = useCallback(async (a: Alvo, d: DadosFinalizar, opcoes: { proxima?: Alvo | null; iniciarDepois?: Alvo | null; registrar?: (() => void) | null } = {}) => {
    const r = await mudar(() => agir(a.id, { acao: 'finalizar', ...d }));
    if (!r) return false;
    fechar();
    if (opcoes.iniciarDepois) {
      await iniciar(opcoes.iniciarDepois);
      return true;
    }
    const acoes: AcaoAviso[] = [{ rotulo: 'Desfazer', fazer: () => void desfazer(a.id, r.desfazer) }];
    // tratamento (LED, laser, facial): registrar a sessão fica a um toque, sem atrasar o fluxo
    if (opcoes.registrar) acoes.push({ rotulo: 'Registrar sessão', fazer: opcoes.registrar });
    const prox = opcoes.proxima;
    if (prox) acoes.push({ rotulo: `Iniciar ${primeiroNome(prox.cliente)}`, forte: true, fazer: () => void iniciar(prox) } as (typeof acoes)[number]);
    avisar({ texto: `${primeiroNome(a.cliente)} finalizada. ${reais(d.valor)} ${fraseDoPagamento(d.pagamento)}.`, acoes });
    return true;
  }, [mudar, fechar, iniciar, avisar, desfazer]);

  const faltou = useCallback(async (a: Alvo, opcoes: { fecharFolha?: boolean } = {}) => {
    const r = await mudar(() => agir(a.id, { acao: 'faltou' }));
    if (!r) return;
    if (opcoes.fecharFolha !== false) fechar();
    avisar({ texto: `${primeiroNome(a.cliente)} marcada como falta.`, acoes: [{ rotulo: 'Desfazer', fazer: () => void desfazer(a.id, r.desfazer) }] });
  }, [mudar, fechar, avisar, desfazer]);

  const cancelar = useCallback(async (a: Alvo) => {
    const r = await mudar(() => agir(a.id, { acao: 'cancelar' }));
    if (!r) return;
    fechar();
    avisar({ texto: `${primeiroNome(a.cliente)} cancelada. O horário ficou livre.`, acoes: [{ rotulo: 'Desfazer', fazer: () => void desfazer(a.id, r.desfazer) }] });
  }, [mudar, fechar, avisar, desfazer]);

  const receber = useCallback(async (a: AtendimentoDTO, pagamento: Exclude<Pagamento, 'depois'>) => {
    const r = await mudar(() => agir(a.id, { acao: 'receber', pagamento }));
    if (!r) return;
    avisar({ texto: `${reais(a.valor ?? a.preco)} de ${primeiroNome(a.cliente)} recebido ${fraseDoPagamento(pagamento)}.`, acoes: [{ rotulo: 'Desfazer', fazer: () => void desfazer(a.id, r.desfazer) }] });
  }, [mudar, avisar, desfazer]);

  const corrigir = useCallback(async (a: Alvo, realInicio: number, realFim: number) => {
    const r = await mudar(() => agir(a.id, { acao: 'corrigir', realInicio, realFim }));
    if (!r) return false;
    avisar({ texto: `Horários de ${primeiroNome(a.cliente)} corrigidos.`, acoes: [{ rotulo: 'Desfazer', fazer: () => void desfazer(a.id, r.desfazer) }] });
    return true;
  }, [mudar, avisar, desfazer]);

  const observacao = useCallback(async (a: Alvo, texto: string | null) => {
    return !!(await mudar(() => agir(a.id, { acao: 'observacao', observacao: texto })));
  }, [mudar]);

  return { iniciar, finalizar, faltou, cancelar, receber, corrigir, observacao, desfazer };
}
