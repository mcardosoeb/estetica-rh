'use client';
/**
 * Ficha de saúde preenchida pela própria cliente, pelo link que a Rafaela mandou (ou depois de marcar pelo link).
 * Nada da ficha volta para o navegador: a página só recebe o primeiro nome. Depois de enviar, o link para de valer.
 */
import { useEffect, useRef, useState } from 'react';
import type { Ficha } from '@/lib/evolucao';
import type { Mundo } from '@/lib/tipos';
import { FICHA_VAZIA, FormFicha, fichaCompleta } from '@/componentes/FormFicha';

export function FichaPublica({ mundo, token }: { mundo: Mundo; token: string }) {
  const [pagina, setPagina] = useState<{ nome: string; estetica: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ficha, setFicha] = useState<Ficha>(FICHA_VAZIA);
  const [conferir, setConferir] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [pronto, setPronto] = useState(false);
  const [site, setSite] = useState('');
  const titulo = useRef<HTMLHeadingElement>(null);
  const base = `/api/publico/${mundo}/ficha/${encodeURIComponent(token)}`;

  useEffect(() => {
    fetch(base).then(async r => {
      const j = await r.json().catch(() => null);
      if (!r.ok) setErro(j?.erro?.mensagem ?? 'Link inválido.');
      else setPagina(j);
    }).catch(() => setErro('Sem internet. Confira a conexão e abra o link de novo.'));
  }, [base]);
  useEffect(() => { if (pronto) titulo.current?.focus(); }, [pronto]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fichaCompleta(ficha)) {
      setConferir(true);
      document.querySelector('.sem-resposta')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setEnviando(true);
    try {
      const r = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ficha, site }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErro(j?.erro?.mensagem ?? 'Não deu para enviar. Tente de novo.'); return; }
      setPronto(true);
    } catch {
      setErro('Sem internet. Suas respostas continuam aqui; tente enviar de novo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="pub">
      <header className="pub-topo">
        <span role="img" aria-label="Rafaela Holsbach Estética" className="pub-logo" />
        {mundo === 'demo' && <p className="pub-demo">Demonstração: nada aqui é de verdade</p>}
      </header>
      <main className="pub-cartao ficha-publica">
        {!pagina && !erro && <p className="pub-carregando" role="status">Abrindo a ficha…</p>}
        {erro && !pagina && <p className="pub-erro" role="alert">{erro}</p>}
        {pagina && !pronto && (
          <form onSubmit={enviar} noValidate>
            <h1 className="pub-titulo">Ficha de saúde</h1>
            <p className="pub-texto">Oi, {pagina.nome}! Antes da sua sessão, responda estas perguntas. Suas respostas ficam só com a Rafaela, com sigilo.</p>
            <FormFicha ficha={ficha} onMudar={setFicha} paraCliente conferir={conferir} />
            <input className="pub-escondido" tabIndex={-1} autoComplete="off" aria-hidden="true" value={site} onChange={e => setSite(e.target.value)} name="site" />
            {erro && <p className="pub-erro" role="alert">{erro}</p>}
            <p className="pub-nota">Ao enviar, você confirma que as respostas são verdadeiras. Se algo mudar até a sessão, avise a Rafaela.</p>
            <button type="submit" className="pub-btn largo" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar ficha'}</button>
          </form>
        )}
        {pronto && (
          <section className="pub-pronto">
            <h1 className="pub-titulo" tabIndex={-1} ref={titulo}>Ficha enviada. Obrigada, {pagina?.nome}!</h1>
            <p className="pub-texto">A Rafaela vai conferir antes da sua sessão. Pode fechar esta página.</p>
          </section>
        )}
      </main>
    </div>
  );
}
