'use client';
/**
 * Gráficos dos Resultados, em HTML simples: barras horizontais (uma cor por gráfico) e a grade de horários livres
 * (uma cor só, do mais escuro ao mais claro). Cada marca mostra uma dica ao passar o mouse ou ao receber foco pelo
 * teclado, e cada gráfico tem a sua versão em tabela.
 */
import { useCallback, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { duracaoTexto } from '@/lib/tempo';
import type { LinhaGradeDTO } from '@/lib/tipos';

/* ------------------------------------------------------------------ dica */

interface DicaEstado {
  texto: string;
  x: number;
  y: number;
}

function useDica() {
  const caixaRef = useRef<HTMLDivElement>(null);
  const [dica, setDica] = useState<DicaEstado | null>(null);
  const mostrar = useCallback((alvo: HTMLElement, texto: string) => {
    const caixa = caixaRef.current;
    if (!caixa) return;
    // nas barras, a dica aparece sobre a ponta da barra; nas células, sobre a célula
    const ancora = alvo.querySelector<HTMLElement>('[data-ancora]');
    const r = (ancora ?? alvo).getBoundingClientRect();
    const c = caixa.getBoundingClientRect();
    const meia = Math.min(150, c.width / 2);
    const x = ancora ? r.right - c.left : r.left + r.width / 2 - c.left;
    setDica({ texto, x: Math.min(Math.max(x, meia), c.width - meia), y: r.top - c.top });
  }, []);
  const esconder = useCallback(() => setDica(null), []);
  const eventos = useCallback((texto: string) => ({
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => mostrar(e.currentTarget, texto),
    onPointerLeave: esconder,
    onFocus: (e: React.FocusEvent<HTMLElement>) => mostrar(e.currentTarget, texto),
    onBlur: esconder,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') esconder();
    },
  }), [mostrar, esconder]);
  const elemento = dica ? <div className="dica" role="tooltip" style={{ left: dica.x, top: dica.y }}>{dica.texto}</div> : null;
  return { caixaRef, eventos, elemento };
}

/* ------------------------------------------------------------------ moldura com a versão em tabela */

export function Figura({ titulo, sub, tabela, children, id, acoes }: {
  titulo: string;
  sub?: ReactNode;
  /** A mesma informação em tabela (para leitor de tela e para quem prefere números). */
  tabela?: ReactNode;
  children: ReactNode;
  id?: string;
  acoes?: ReactNode;
}) {
  const [emTabela, setEmTabela] = useState(false);
  const tituloId = useId();
  return (
    <section className="figura" aria-labelledby={tituloId} id={id}>
      <h2 className="figura-titulo" id={tituloId}>{titulo}</h2>
      {sub && <p className="figura-sub">{sub}</p>}
      <div className="figura-corpo">{emTabela && tabela ? tabela : children}</div>
      {(tabela || acoes) && (
        <div className="figura-acoes">
          {tabela && (
            <button className="link-btn" onClick={() => setEmTabela(v => !v)}>
              {emTabela ? 'Ver gráfico' : 'Ver em tabela'}
            </button>
          )}
          {acoes}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ barras horizontais */

export interface ItemBarra {
  id: string;
  rotulo: string;
  sub?: string;
  valor: number;
  /** Número na ponta da barra. */
  texto: string;
  /** Frase completa da dica (e do leitor de tela). */
  dica: string;
}

export function Barras({ itens, referencia, tom = 'bloco', maximo, descricao }: {
  itens: ItemBarra[];
  /** Linha tracejada de referência (ex.: média). */
  referencia?: { valor: number; texto: string } | null;
  tom?: 'bloco' | 'led';
  maximo?: number;
  descricao: string;
}) {
  const { caixaRef, eventos, elemento } = useDica();
  const max = maximo ?? (Math.max(1, ...itens.map(i => i.valor), referencia?.valor ?? 0));
  const pos = referencia ? Math.min(1, referencia.valor / max) : 0;
  return (
    <div className={`barras tom-${tom}${referencia ? ' com-ref' : ''}`} ref={caixaRef}>
      <ul className="barras-lista" aria-label={descricao}>
        {itens.map(i => (
          <li key={i.id} className="barra-linha" tabIndex={0} aria-label={i.dica} {...eventos(i.dica)}>
            <span className="barra-rotulo" aria-hidden="true">
              <span className="barra-nome">{i.rotulo}</span>
              {i.sub && <span className="barra-sub">{i.sub}</span>}
            </span>
            <span className="barra-trilho" aria-hidden="true">
              <span className="barra" data-ancora style={{ '--v': Math.max(0, Math.min(1, i.valor / max)) } as CSSProperties} />
              <span className="barra-valor">{i.texto}</span>
            </span>
          </li>
        ))}
      </ul>
      {referencia && (
        <div className="barras-ref" aria-hidden="true" style={{ '--pos': pos } as CSSProperties}>
          <span className={`barras-ref-texto${pos > 0.62 ? ' antes' : ''}`}>{referencia.texto}</span>
        </div>
      )}
      {elemento}
    </div>
  );
}

/* ------------------------------------------------------------------ grade de horários livres */

/** Cinco tons de um verde-água só (o mesmo dos espaços livres da agenda), do mais escuro ao mais claro. */
export const RAMPA_LIVRE = ['#346067', '#447B85', '#5598A3', '#6FB5C0', '#8FD1DC'];

export function nivelLivre(media: number, max: number): number {
  if (media <= 0 || max <= 0) return 0;
  return Math.min(5, Math.max(1, Math.ceil((media / max) * 5)));
}

const PARTES = [
  { chave: 'manha', nome: 'Manhã', frase: 'de manhã' },
  { chave: 'tarde', nome: 'Tarde', frase: 'à tarde' },
] as const;

export function GradeLivre({ grade, descricao }: { grade: LinhaGradeDTO[]; descricao: string }) {
  const { caixaRef, eventos, elemento } = useDica();
  const max = Math.max(0, ...grade.flatMap(l => [l.manha?.media ?? 0, l.tarde?.media ?? 0]));
  return (
    <div className="grade" ref={caixaRef}>
      <div className="grade-tabela" role="table" aria-label={descricao}>
        <div className="grade-linha grade-cab" role="row">
          <span role="columnheader"><span className="so-leitor">Dia</span></span>
          {PARTES.map(p => <span key={p.chave} role="columnheader">{p.nome}</span>)}
        </div>
        {grade.map(l => (
          <div key={l.diaSemana} className="grade-linha" role="row">
            <span className="grade-dia" role="rowheader">{l.nome}</span>
            {PARTES.map(p => {
              const c = l[p.chave];
              if (!c) return <span key={p.chave} role="cell" className="celula fechada">Fechado</span>;
              if (!c.dias) return <span key={p.chave} role="cell" className="celula fechada">Ainda não passou</span>;
              const n = nivelLivre(c.media, max);
              const quando = `${l.nome} ${p.frase}`;
              const dica = c.dias > 1
                ? `${quando}: ${duracaoTexto(c.media)} livre por dia, em média (${duracaoTexto(c.livre)} em ${c.dias} dias).`
                : `${quando}: ${duracaoTexto(c.livre)} livre.`;
              return (
                <span key={p.chave} role="cell" tabIndex={0} aria-label={dica} className={`celula n${n}`}
                  style={n ? ({ '--cor': RAMPA_LIVRE[n - 1] } as CSSProperties) : undefined} {...eventos(dica)}>
                  {duracaoTexto(c.media)}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <div className="grade-escala" aria-hidden="true">
        <span>Menos livre</span>
        <span className="grade-escala-cores">
          <i style={{ background: 'var(--done)' }} />
          {RAMPA_LIVRE.map(c => <i key={c} style={{ background: c }} />)}
        </span>
        <span>Mais livre</span>
      </div>
      {elemento}
    </div>
  );
}
