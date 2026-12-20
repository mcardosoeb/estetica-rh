import type { Metadata } from 'next';
import { TelaProcedimentos } from '@/telas/Procedimentos';

export const metadata: Metadata = { title: 'Procedimentos' };

export default function Page() {
  return <TelaProcedimentos />;
}
