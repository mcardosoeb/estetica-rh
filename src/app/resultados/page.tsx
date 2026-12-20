import type { Metadata } from 'next';
import { TelaResultados } from '@/telas/Resultados';
import './resultados.css';

export const metadata: Metadata = { title: 'Resultados' };

export default function Page() {
  return <TelaResultados />;
}
