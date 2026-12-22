'use client';
import { useCallback } from 'react';
import { useApp } from '@/cliente/app';
import { rascunhoVazio } from '@/cliente/rascunho';

/** Abre o Marcar com a cliente escolhida (e, se houver, já no dia sugerido pelo plano). */
export function useRascunhoDaCliente(clienteId: string, clienteNome: string) {
  const { abrir, setRascunho } = useApp();
  return useCallback((data: string | null) => {
    setRascunho(rascunhoVazio({ clienteId, clienteNome, passo: 'procedimento', data }));
    abrir({ tipo: 'marcar' });
  }, [abrir, setRascunho, clienteId, clienteNome]);
}
