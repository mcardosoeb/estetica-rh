import type { Metadata } from 'next';
import { APP } from '@/lib/config';

export const metadata: Metadata = { title: 'Política de privacidade' };

export default function Privacidade() {
  return (
    <article>
      <h1>Política de privacidade</h1>
      <p className="legal-data">Atualizada em 21 de dezembro de 2026</p>
      <p>
        Este é o app de agenda de {APP.marca}, usado pela própria esteticista para organizar os atendimentos
        e pelas clientes para marcar horário pelo link de agendamento.
      </p>

      <h2>O que guardamos</h2>
      <ul>
        <li>Das clientes: nome, WhatsApp e a observação que ela escrever ao marcar, além dos horários e procedimentos marcados.</li>
        <li>Da esteticista: o e-mail da conta Google usada para entrar no app.</li>
      </ul>

      <h2>Google Agenda</h2>
      <p>
        Quando a esteticista conecta a conta Google dela, o app pede apenas duas permissões: ver a lista de agendas e criar,
        mudar e apagar os eventos que ele mesmo cria na agenda escolhida. O app lê os compromissos dessa agenda só para não
        marcar atendimentos por cima deles. Ele nunca altera nem apaga eventos que não criou, nunca envia convites ou e-mails
        e não acessa e-mails, contatos, arquivos ou agendas de outras pessoas.
      </p>
      <p>
        O uso das informações recebidas das APIs do Google segue a{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Política de dados do usuário dos serviços de API do Google</a>,
        incluindo os requisitos de uso limitado.
      </p>

      <h2>Para que usamos</h2>
      <p>
        Somente para organizar a agenda da estética e falar com a cliente sobre o horário dela. Os dados não são vendidos,
        não são compartilhados com terceiros e não são usados para publicidade.
      </p>

      <h2>Onde ficam e como protegemos</h2>
      <p>
        Os dados ficam no servidor do app, com acesso restrito ao login Google autorizado da esteticista. As chaves de acesso
        ao Google ficam criptografadas. O app não grava dados de clientes nos registros do sistema.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Pela Lei Geral de Proteção de Dados (LGPD), a cliente pode pedir para ver, corrigir ou apagar os dados dela falando
        diretamente com a esteticista pelo WhatsApp. A esteticista pode desconectar o Google Agenda a qualquer momento em
        Ajustes, o que tira na hora o acesso do app, ou pela página de permissões da conta Google.
      </p>
    </article>
  );
}
