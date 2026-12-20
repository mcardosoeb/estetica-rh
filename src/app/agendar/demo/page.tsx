import type { Metadata } from 'next';
import { AgendarPublico } from '@/telas/AgendarPublico';
import '../agendar.css';

export const metadata: Metadata = { title: 'Agendar horário (demonstração)', robots: { index: false, follow: false } };

/** O mesmo link na demonstração: marca na agenda fictícia, para experimentar. */
export default function Page() {
  return <AgendarPublico mundo="demo" />;
}
