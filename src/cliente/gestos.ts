'use client';
/**
 * Passar o dedo para o lado troca de dia, semana ou mês (como no Google Agenda).
 * Só conta um gesto claramente horizontal; rolar para cima e para baixo continua normal.
 * No computador, as setas do teclado fazem o mesmo (fora de campos de texto).
 */
import { useEffect, useRef } from 'react';

const MINIMO = 56;

export function useDeslizar<T extends HTMLElement>(onAnterior: () => void, onProximo: () => void, ligado = true) {
  const ref = useRef<T>(null);
  const cb = useRef({ onAnterior, onProximo });
  useEffect(() => {
    cb.current = { onAnterior, onProximo };
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || !ligado) return;
    let x0 = 0, y0 = 0, t0 = 0, ativo = false;
    const inicio = (e: TouchEvent) => {
      if (e.touches.length !== 1) { ativo = false; return; }
      // dentro de algo que rola para o lado (ex.: fileira de dias), o gesto é dele
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest('[data-rola-lado]')) { ativo = false; return; }
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); ativo = true;
    };
    const fim = (e: TouchEvent) => {
      if (!ativo) return;
      ativo = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - x0, dy = t.clientY - y0;
      if (Math.abs(dx) < MINIMO || Math.abs(dx) < Math.abs(dy) * 1.6 || Date.now() - t0 > 800) return;
      if (dx < 0) cb.current.onProximo();
      else cb.current.onAnterior();
    };
    const cancelar = () => { ativo = false; };
    el.addEventListener('touchstart', inicio, { passive: true });
    el.addEventListener('touchend', fim, { passive: true });
    el.addEventListener('touchcancel', cancelar, { passive: true });
    return () => {
      el.removeEventListener('touchstart', inicio);
      el.removeEventListener('touchend', fim);
      el.removeEventListener('touchcancel', cancelar);
    };
  }, [ligado]);

  // setas do teclado (só quando nenhuma folha está aberta e o foco não está num campo)
  useEffect(() => {
    if (!ligado) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const foco = document.activeElement as HTMLElement | null;
      if (foco && (foco.closest('input, textarea, select, [contenteditable="true"], [role="slider"]'))) return;
      if (document.querySelector('.folha-host')) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft') cb.current.onAnterior();
      else cb.current.onProximo();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ligado]);

  return ref;
}
