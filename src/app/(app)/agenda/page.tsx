import type { Metadata } from 'next';
import { TelaAgenda } from '@/telas/Agenda';

export const metadata: Metadata = { title: 'Agenda' };

export default function Page() {
  return <TelaAgenda />;
}
