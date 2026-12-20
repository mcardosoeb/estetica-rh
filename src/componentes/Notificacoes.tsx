'use client';
/** Sino no topo: horários que as clientes marcaram sozinhas pelo link e ela ainda não viu. */
import { useEffect, useRef, useState } from 'react';
import { pedir } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { hh } from '@/lib/tempo';
import { Icone } from './Icone';

export function Notificacoes() {
  const { estado, abrir, mudar, recarregarEstado } = useApp();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const novos = estado?.novosLink ?? [];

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

  const rotulo = novos.length ? `Notificações: ${novos.length} ${novos.length === 1 ? 'novo horário' : 'novos horários'} pelo link` : 'Notificações';

  return (
    <div className="notif" ref={caixa}>
      <button className={`icon-btn${aberto ? ' atual' : ''}`} onClick={() => setAberto(a => !a)} aria-label={rotulo} aria-expanded={aberto} aria-haspopup="dialog" title="Notificações">
        <Icone nome="sino" />
        {novos.length > 0 && <span className="notif-conta" aria-hidden="true">{novos.length > 9 ? '9+' : novos.length}</span>}
      </button>
      {aberto && (
        <div className="notif-painel" role="dialog" aria-label="Notificações">
          <p className="notif-titulo">Notificações</p>
          {!novos.length && <p className="notif-vazio">Nada novo. Quando uma cliente marcar pelo link, aparece aqui.</p>}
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
        </div>
      )}
    </div>
  );
}
