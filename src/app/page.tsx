'use client';
import { useEffect, useState } from 'react';
import { hh } from '@/lib/tempo';
import type { DiaDTO } from '@/lib/tipos';

/** Etapa 1: lista simples do dia para conferir os dados. A tela Hoje de verdade vem na etapa 2. */
export default function Hoje() {
  const [dia, setDia] = useState<DiaDTO | null>(null);
  useEffect(() => {
    fetch('/api/dia').then(r => r.json()).then(setDia);
  }, []);
  if (!dia) return <main style={{ padding: 24 }}>Carregando…</main>;
  return (
    <main style={{ padding: 24 }}>
      <h1 style={{ fontStretch: '112%' }}>{dia.nome}</h1>
      <ul style={{ listStyle: 'none', marginTop: 16, lineHeight: 1.8 }}>
        {dia.atendimentos.map(a => (
          <li key={a.id}>{hh(a.inicio)} {a.cliente}, {a.rotulo} ({a.status})</li>
        ))}
        {dia.compromissos.map(c => (
          <li key={c.id}>{hh(c.inicio)} {c.titulo} (Google)</li>
        ))}
      </ul>
    </main>
  );
}
