import type { Metadata } from 'next';
import { TelaAjusteUnico } from '@/telas/AjusteUnico';
import { SecaoLink } from '@/telas/AjustesLink';

export const metadata: Metadata = { title: 'Link de agendamento' };

export default function Page() {
  return <TelaAjusteUnico><SecaoLink /></TelaAjusteUnico>;
}
