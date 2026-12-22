import type { Metadata } from 'next';
import { FichaPublica } from '@/telas/FichaPublica';
import '../../../agendar/agendar.css';
import '@/componentes/evolucao.css';

export const metadata: Metadata = { title: 'Ficha de saúde (demonstração)', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <FichaPublica mundo="demo" token={token} />;
}
