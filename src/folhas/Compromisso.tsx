'use client';
/** Compromisso que veio do Google Agenda: ocupa o horário; pode virar atendimento em poucos toques. */
import { useApp } from '@/cliente/app';
import { rascunhoVazio } from '@/cliente/rascunho';
import { hh } from '@/lib/tempo';
import type { CompromissoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';

export function FolhaCompromisso({ compromisso: c, data }: { compromisso: CompromissoDTO; data: string }) {
  const { fechar, abrir, setRascunho } = useApp();
  const transformar = () => {
    setRascunho(rascunhoVazio({
      googleId: c.id, googleTitulo: c.titulo, espaco: { data, inicio: c.inicio, fim: c.fim },
      data, inicio: c.inicio, duracao: c.fim - c.inicio, duracaoAjustada: true,
    }));
    abrir({ tipo: 'marcar' });
  };
  return (
    <Folha titulo={c.titulo} onFechar={fechar} classe="folha-detalhe">
      <p className="folha-lead">{hh(c.inicio)} às {hh(c.fim)}</p>
      <p className="folha-sub">Do seu Google Agenda. Ocupa o horário; o app não muda nem apaga eventos que não criou.</p>
      {c.recorrente && <p className="folha-nota">Faz parte de uma série que se repete. Transformar muda só este dia.</p>}
      <button className="btn-secundario largo" onClick={transformar}>Transformar em atendimento</button>
    </Folha>
  );
}
