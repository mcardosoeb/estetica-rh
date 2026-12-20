import type { Metadata } from 'next';
import { TelaAjusteUnico } from '@/telas/AjusteUnico';
import { SecaoDados } from '@/telas/AjustesDados';

export const metadata: Metadata = { title: 'Planilhas e cópia' };

export default function Page() {
  return <TelaAjusteUnico><SecaoDados /></TelaAjusteUnico>;
}
