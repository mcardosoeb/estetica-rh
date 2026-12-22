'use client';
/** Manda para a cliente o link da ficha de saúde (ela preenche no celular dela; depois você confere). */
import { useState } from 'react';
import { useApp } from '@/cliente/app';
import { acaoEvolucao } from '@/cliente/evolucao';
import { copiarTexto } from '@/cliente/telas';
import { APP } from '@/lib/config';
import { linkWhatsApp } from '@/lib/texto';

export function EnviarFicha({ clienteId, nome, telefone, compacto = false }: { clienteId: string; nome: string; telefone: string | null; compacto?: boolean }) {
  const { mudar, avisar } = useApp();
  const [link, setLink] = useState<string | null>(null);

  const gerar = async (): Promise<string | null> => {
    if (link) return link;
    const r = await mudar(() => acaoEvolucao<{ token: string; mundo: string }>({ acao: 'convite', clienteId }));
    if (!r) return null;
    const url = `${window.location.origin}/ficha/${r.mundo === 'demo' ? 'demo/' : ''}${r.token}`;
    setLink(url);
    return url;
  };
  const texto = (url: string) => `Oi, ${nome}! Antes da sua sessão, preencha sua ficha de saúde por este link (leva uns 2 minutos): ${url}\n${APP.marca}`;
  const whats = async () => {
    // abre a janela antes (o celular bloqueia janelas abertas depois de esperar a internet)
    const janela = window.open('', '_blank');
    const url = await gerar();
    const w = url ? linkWhatsApp(telefone, texto(url)) : null;
    if (janela && w) janela.location.href = w;
    else janela?.close();
  };
  const copiar = async () => {
    const url = await gerar();
    if (url && await copiarTexto(texto(url))) avisar({ texto: 'Mensagem com o link copiada.' });
  };

  return (
    <div className={`enviar-ficha${compacto ? ' compacto' : ''}`}>
      <p className="enviar-ficha-texto">{compacto ? `Ou mande o link para ${nome} preencher no celular dela.` : `${nome} pode preencher a ficha sozinha pelo celular. Depois você confere aqui.`}</p>
      <div className="linha-botoes">
        {linkWhatsApp(telefone) && <button className="btn-secundario" onClick={() => void whats()}>Mandar no WhatsApp</button>}
        <button className="btn-secundario" onClick={() => void copiar()}>Copiar link</button>
      </div>
    </div>
  );
}
