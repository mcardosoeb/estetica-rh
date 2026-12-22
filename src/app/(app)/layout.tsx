import { Aplicativo } from '@/cliente/app';
import { Casca } from '@/componentes/Casca';
import './app.css';
import '@/componentes/evolucao.css';

/** O app da Rafaela (com login nos dados reais). A página pública de agendamento fica fora daqui. */
export default function LayoutApp({ children }: { children: React.ReactNode }) {
  return (
    <Aplicativo>
      <Casca>{children}</Casca>
    </Aplicativo>
  );
}
