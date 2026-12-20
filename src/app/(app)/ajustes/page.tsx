import type { Metadata } from 'next';
import { TelaAjustes } from '@/telas/Ajustes';

export const metadata: Metadata = { title: 'Ajustes' };

export default function Page() {
  return <TelaAjustes />;
}
