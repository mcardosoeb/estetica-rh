'use client';
/**
 * Folha (diálogo): embaixo no celular, na lateral no tablet e no computador.
 * Foco vai para o título ao abrir, Esc fecha, o foco volta para quem abriu.
 */
import { useEffect, useRef } from 'react';
import { Icone } from './Icone';

interface Props {
  titulo: string;
  onFechar: () => void;
  onVoltar?: (() => void) | null;
  passos?: string[];
  passo?: number;
  classe?: string;
  rodape?: React.ReactNode;
  extraTopo?: React.ReactNode;
  children: React.ReactNode;
}

export function Folha({ titulo, onFechar, onVoltar, passos, passo = 0, classe, rodape, extraTopo, children }: Props) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const folhaRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    tituloRef.current?.focus({ preventScroll: true });
    return () => { anterior?.focus?.({ preventScroll: true }); };
  }, []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onFechar(); }
      if (e.key === 'Tab' && folhaRef.current) {
        const foc = folhaRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!foc.length) return;
        const primeiro = foc[0], ultimo = foc[foc.length - 1];
        if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
      }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onFechar]);

  // ao trocar de passo, o foco volta para o título (leitores de tela anunciam a mudança)
  useEffect(() => { tituloRef.current?.focus({ preventScroll: true }); }, [passo]);

  return (
    <div className="folha-host">
      <div className="folha-fundo" onClick={onFechar} aria-hidden="true" />
      <section ref={folhaRef} className={`folha${classe ? ` ${classe}` : ''}`} role="dialog" aria-modal="true" aria-labelledby="folha-titulo">
        <header className="folha-topo">
          {onVoltar ? (
            <button className="icon-btn" onClick={onVoltar} aria-label="Voltar"><Icone nome="voltar" /></button>
          ) : <span className="icon-espaco" />}
          <h2 id="folha-titulo" ref={tituloRef} tabIndex={-1}>{titulo}</h2>
          <button className="icon-btn" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" /></button>
        </header>
        {extraTopo}
        {passos && (
          <ol className="passos" aria-label="Etapas">
            {passos.map((p, i) => (
              <li key={p} className={i < passo ? 'feito' : i === passo ? 'atual' : ''} aria-current={i === passo ? 'step' : undefined}>{p}</li>
            ))}
          </ol>
        )}
        <div className="folha-corpo">{children}</div>
        {rodape && <footer className="folha-rodape">{rodape}</footer>}
      </section>
    </div>
  );
}
