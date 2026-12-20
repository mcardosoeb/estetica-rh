'use client';
import { useEffect, useState } from 'react';

/** Largura da janela (para escolher a escala da linha do tempo). */
export function useLargura(): number {
  const [w, setW] = useState(390);
  useEffect(() => {
    const f = () => setW(window.innerWidth);
    f();
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return w;
}

/** Computador: tela larga com mouse. Tablet deitado continua sendo tablet (toque). */
export function useComputador(): boolean {
  const [sim, setSim] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1100px)');
    const f = () => setSim(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return sim;
}

export function pxPorMinuto(largura: number): number {
  // escala mais baixa: pelo menos meio dia de trabalho cabe na tela de uma vez
  return largura >= 1000 ? 1.3 : largura >= 600 ? 1.6 : 1.45;
}

/** Copia texto (com alternativa para navegadores antigos). */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* tenta o jeito antigo */
  }
  const ta = document.createElement('textarea');
  ta.value = texto;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}
