import type { Metadata } from 'next';
import { TelaAjusteUnico } from '@/telas/AjusteUnico';
import { SecaoGoogle } from '@/telas/AjustesGoogle';

export const metadata: Metadata = { title: 'Google Agenda' };

export default function Page() {
  return <TelaAjusteUnico><SecaoGoogle /></TelaAjusteUnico>;
}
