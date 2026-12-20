import { linkWhatsApp } from '@/lib/texto';
import { Icone } from './Icone';

/** O número abre a conversa no WhatsApp (link direto). Número que não dá para usar no WhatsApp: liga. */
export function TelefoneCliente({ telefone, nome }: { telefone: string | null; nome: string }) {
  if (!telefone) return null;
  const wa = linkWhatsApp(telefone);
  if (!wa) return <a className="cliente-tel" href={`tel:${telefone.replace(/[^\d+]/g, '')}`}><Icone nome="telefone" /><span>{telefone}</span></a>;
  return (
    <a className="cliente-tel" href={wa} target="_blank" rel="noopener noreferrer" aria-label={`${telefone}, abrir conversa com ${nome} no WhatsApp`}>
      <Icone nome="conversa" /><span>{telefone}</span><span className="cliente-tel-onde">WhatsApp</span>
    </a>
  );
}
