'use client';
/** Preferências simples guardadas no aparelho (ex.: ver a agenda por dia ou por semana). */
import { useCallback, useSyncExternalStore } from 'react';

const ouvintes = new Set<() => void>();

function assinar(f: () => void) {
  ouvintes.add(f);
  window.addEventListener('storage', f);
  return () => {
    ouvintes.delete(f);
    window.removeEventListener('storage', f);
  };
}

export function usePreferencia<T extends string>(chave: string, padrao: T, validos: readonly T[]): [T, (v: T) => void] {
  const valor = useSyncExternalStore(
    assinar,
    () => {
      try {
        const v = localStorage.getItem(`encaixe:${chave}`);
        return v !== null && (validos as readonly string[]).includes(v) ? (v as T) : padrao;
      } catch {
        return padrao;
      }
    },
    () => padrao,
  );
  const mudar = useCallback((v: T) => {
    try {
      localStorage.setItem(`encaixe:${chave}`, v);
    } catch {
      /* nada */
    }
    for (const f of ouvintes) f();
  }, [chave]);
  return [valor, mudar];
}
