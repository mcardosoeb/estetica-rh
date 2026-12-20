import type { Metadata } from 'next';
import { TelaClientes } from '@/telas/Clientes';

export const metadata: Metadata = { title: 'Clientes' };

export default function Page() {
  return <TelaClientes />;
}
