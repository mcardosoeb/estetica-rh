'use client';
/** Sino no topo: horários que as clientes marcaram sozinhas pelo link e ela ainda não viu. */
import { useEffect, useRef, useState } from 'react';
import { pedir } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import { fraseDia, hh, paraLocal } from '@/lib/tempo';
import { APP } from '@/lib/config';
import { textoPerguntaPos } from '@/lib/evolucao';
import { linkWhatsApp, primeiroNome } from '@/lib/texto';
import { Icone } from './Icone';

export function Notificacoes() {
  const { estado, abrir, mudar, recarregarEstado } = useApp();
  const [aberto, setAberto] = useState(false);
  const hoje = paraLocal(useAgora(60000)).data;
  const caixa = useRef<HTMLDivElement>(null);
  const novos = estado?.novosLink ?? [];
  const pos = estado?.perguntasPos ?? [];
  const total = novos.length + pos.length;

  // fecha ao tocar fora ou no Esc
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);

  const vi = async () => {
    const r = await mudar(() => pedir('/api/link/vistos', { metodo: 'POST', corpo: {} }));
    if (r) { await recarregarEstado(); setAberto(false); }
  };

  const partes = [
    novos.length ? `${novos.length} ${novos.length === 1 ? 'novo horário' : 'novos horários'} pelo link` : '',
    pos.length ? `${pos.length} ${pos.length === 1 ? 'cliente' : 'clientes'} para perguntar como ficou a pele` : '',
  ].filter(Boolean);
  const rotulo = total ? `Notificações: ${partes.join(', ')}` : 'Notificações';
  const perguntado = async (atendimentoId: string) => {
    await mudar(() => pedir('/api/evolucao', { metodo: 'POST', corpo: { acao: 'pos_perguntado', atendimentoId } }));
    void recarregarEstado();
  };

  return (
    <div className="notif" ref={caixa}>
      <button className={`icon-btn${aberto ? ' atual' : ''}`} onClick={() => setAberto(a => !a)} aria-label={rotulo} aria-expanded={aberto} aria-haspopup="dialog" title="Notificações">
        <Icone nome="sino" />
        {total > 0 && <span className="notif-conta" aria-hidden="true">{total > 9 ? '9+' : total}</span>}
      </button>
      {aberto && (
        <div className="notif-painel" role="dialog" aria-label="Notificações">
          <p className="notif-titulo">Notificações</p>
          {!total && <p className="notif-vazio">Nada novo. Quando uma cliente marcar pelo link, aparece aqui.</p>}
          {novos.length > 0 && (
            <>
              <ul className="notif-lista">
                {novos.map(n => (
                  <li key={n.id}>
                    <button className="notif-item" onClick={() => { setAberto(false); abrir({ tipo: 'detalhe', id: n.id }); setTimeout(() => void recarregarEstado(), 1200); }}>
                      <span className="notif-ponto" aria-hidden="true" />
                      <span className="notif-texto">
                        <span><b>{n.cliente}</b> marcou pelo link</span>
                        <span className="notif-sub">{n.procedimentos}, {n.rotulo === 'Hoje' || n.rotulo === 'Amanhã' ? n.rotulo.toLowerCase() : n.rotulo} às {hh(n.inicio)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <button className="link-btn pequeno notif-vi" onClick={() => void vi()}>Marcar tudo como visto</button>
            </>
          )}
          {pos.length > 0 && (
            <>
              <p className="notif-secao">Perguntar como ficou a pele</p>
              <ul className="notif-lista">
                {pos.map(p => {
                  const w = linkWhatsApp(p.telefone, textoPerguntaPos(primeiroNome(p.cliente), p.procedimento, APP.marca));
                  return (
                    <li key={p.atendimentoId} className="notif-pos">
                      <span className="notif-ponto pos" aria-hidden="true" />
                      <span className="notif-texto">
                        <span><b>{p.cliente}</b>, {p.procedimento.toLowerCase()} {fraseDia(p.data, hoje)}</span>
                        <span className="notif-pos-acoes">
                          {w && <a className="link-btn pequeno" href={w} target="_blank" rel="noopener noreferrer" onClick={() => void perguntado(p.atendimentoId)}>Perguntar no WhatsApp</a>}
                          <button className="link-btn pequeno" onClick={() => void perguntado(p.atendimentoId)}>{w ? 'Já perguntei' : 'Feito'}</button>
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
