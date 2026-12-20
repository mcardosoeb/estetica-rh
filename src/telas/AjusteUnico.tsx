'use client';
/** Uma seção de Ajustes na sua própria página (Link de agendamento, Google Agenda, Planilhas e cópia). */
import Link from 'next/link';
import { useApp } from '@/cliente/app';
import { Carregando } from '@/componentes/Estados';
import { Icone } from '@/componentes/Icone';

export function TelaAjusteUnico({ children }: { children: React.ReactNode }) {
  const { estado } = useApp();
  return (
    <div className="tela-ajustes ajuste-unico">
      <Link href="/ajustes" className="link-voltar"><Icone nome="voltar" /><span>Ajustes</span></Link>
      {estado ? children : <Carregando texto="Carregando…" />}
    </div>
  );
}
