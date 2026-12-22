import type { Metadata } from 'next';
import { FichaPublica } from '@/telas/FichaPublica';
import '../../agendar/agendar.css';
import '@/componentes/evolucao.css';

export const metadata: Metadata = { title: 'Ficha de saúde', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** Link que a Rafaela manda para a cliente preencher a ficha (dados reais). */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <FichaPublica mundo="real" token={token} />;
}
