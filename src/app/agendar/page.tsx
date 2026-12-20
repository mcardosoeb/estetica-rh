import type { Metadata } from 'next';
import { AgendarPublico } from '@/telas/AgendarPublico';
import './agendar.css';

export const metadata: Metadata = { title: 'Agendar horário', robots: { index: false, follow: false } };

/** Link que a Rafaela manda para as clientes: agenda de verdade. */
export default function Page() {
  return <AgendarPublico mundo="real" />;
}
