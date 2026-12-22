import type { Metadata } from 'next';
import { APP } from '@/lib/config';

export const metadata: Metadata = { title: 'Termos de uso' };

export default function Termos() {
  return (
    <article>
      <h1>Termos de uso</h1>
      <p className="legal-data">Atualizados em 21 de dezembro de 2026</p>
      <p>
        Este app é a agenda de {APP.marca}. A área da agenda é de uso exclusivo da esteticista, com login pela conta Google
        autorizada. A página de agendamento pode ser usada por qualquer cliente para marcar um horário livre.
      </p>
      <h2>Agendamento pela cliente</h2>
      <ul>
        <li>O horário marcado pelo link entra direto na agenda da esteticista.</li>
        <li>Para mudar ou desmarcar, a cliente fala com a esteticista pelo WhatsApp.</li>
        <li>A esteticista pode remarcar ou cancelar um horário quando for preciso, avisando a cliente.</li>
        <li>Os valores mostrados são os da tabela da estética no momento da marcação.</li>
      </ul>
      <h2>Uso do app</h2>
      <p>
        O app é oferecido como está, para organizar a agenda. Não é permitido usar o link de agendamento para marcar horários
        falsos ou em nome de outra pessoa. Os dados pessoais são tratados como descrito na{' '}
        <a href="/privacidade">Política de privacidade</a>.
      </p>
    </article>
  );
}
