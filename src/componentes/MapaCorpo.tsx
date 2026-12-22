'use client';
/**
 * Mapa do corpo e do rosto: figura feita de formas arredondadas. Cada área é um botão.
 * O tom mostra quantas sessões a área já teve (mais escuro = mais sessões); a área escolhida fica em petróleo.
 */
import { useState } from 'react';
import { AREAS, nomeArea, type Vista } from '@/lib/evolucao';

type Forma =
  | { t: 'r'; x: number; y: number; w: number; h: number; rx?: number; rot?: number }
  | { t: 'e'; cx: number; cy: number; rx: number; ry: number };

const BRACOS: Forma[] = [
  { t: 'r', x: 34, y: 90, w: 21, h: 150, rx: 10.5, rot: 7 },
  { t: 'r', x: 145, y: 90, w: 21, h: 150, rx: 10.5, rot: -7 },
];
const MAOS: Forma[] = [{ t: 'e', cx: 27, cy: 256, rx: 10, ry: 14 }, { t: 'e', cx: 173, cy: 256, rx: 10, ry: 14 }];
const COXAS: Forma[] = [{ t: 'r', x: 70, y: 220, w: 28, h: 88, rx: 14 }, { t: 'r', x: 102, y: 220, w: 28, h: 88, rx: 14 }];
const PERNAS: Forma[] = [{ t: 'r', x: 72, y: 313, w: 24, h: 82, rx: 12 }, { t: 'r', x: 104, y: 313, w: 24, h: 82, rx: 12 }];

/** Ordem importa: o que vem depois fica por cima (linha alba sobre o abdômen). */
const FORMAS: Record<Vista, [string, Forma[]][]> = {
  frente: [
    ['rosto', [{ t: 'e', cx: 100, cy: 36, rx: 21, ry: 26 }]],
    ['pescoco', [{ t: 'r', x: 89, y: 63, w: 22, h: 17, rx: 7 }]],
    ['colo', [{ t: 'r', x: 69, y: 83, w: 62, h: 26, rx: 13 }]],
    ['bracos', BRACOS],
    ['maos', MAOS],
    ['axilas', [{ t: 'e', cx: 60, cy: 104, rx: 9, ry: 12 }, { t: 'e', cx: 140, cy: 104, rx: 9, ry: 12 }]],
    ['areolas', [{ t: 'e', cx: 82, cy: 122, rx: 9, ry: 9 }, { t: 'e', cx: 118, cy: 122, rx: 9, ry: 9 }]],
    ['abdomen', [{ t: 'r', x: 67, y: 136, w: 66, h: 54, rx: 16 }]],
    ['linha_alba', [{ t: 'r', x: 95.5, y: 143, w: 9, h: 40, rx: 4.5 }]],
    ['virilha', [{ t: 'r', x: 73, y: 194, w: 54, h: 22, rx: 11 }]],
    ['coxas', COXAS],
    ['pernas', PERNAS],
    ['pes', [{ t: 'e', cx: 83, cy: 404, rx: 13, ry: 7 }, { t: 'e', cx: 117, cy: 404, rx: 13, ry: 7 }]],
  ],
  costas: [
    ['nuca', [{ t: 'e', cx: 100, cy: 36, rx: 21, ry: 26 }, { t: 'r', x: 89, y: 63, w: 22, h: 17, rx: 7 }]],
    ['costas', [{ t: 'r', x: 63, y: 83, w: 74, h: 66, rx: 18 }]],
    ['bracos', BRACOS],
    ['maos', MAOS],
    ['lombar', [{ t: 'r', x: 67, y: 152, w: 66, h: 32, rx: 14 }]],
    ['gluteos', [{ t: 'e', cx: 85, cy: 203, rx: 16, ry: 18 }, { t: 'e', cx: 115, cy: 203, rx: 16, ry: 18 }]],
    ['coxas', COXAS],
    ['pernas', PERNAS],
  ],
  rosto: [
    ['rosto', [{ t: 'e', cx: 100, cy: 108, rx: 70, ry: 88 }]],
    ['testa', [{ t: 'r', x: 52, y: 34, w: 96, h: 38, rx: 18 }]],
    ['olhos', [{ t: 'e', cx: 70, cy: 92, rx: 18, ry: 9 }, { t: 'e', cx: 130, cy: 92, rx: 18, ry: 9 }]],
    ['nariz', [{ t: 'r', x: 89, y: 88, w: 22, h: 46, rx: 10 }]],
    ['bochechas', [{ t: 'e', cx: 60, cy: 132, rx: 19, ry: 22 }, { t: 'e', cx: 140, cy: 132, rx: 19, ry: 22 }]],
    ['buco', [{ t: 'r', x: 78, y: 142, w: 44, h: 13, rx: 6.5 }]],
    ['queixo', [{ t: 'e', cx: 100, cy: 180, rx: 25, ry: 13 }]],
    ['pescoco', [{ t: 'r', x: 70, y: 200, w: 60, h: 36, rx: 12 }]],
  ],
};

const CAIXA: Record<Vista, string> = { frente: '0 0 200 416', costas: '0 0 200 416', rosto: '0 0 200 240' };
const NOME_VISTA: Record<Vista, string> = { rosto: 'Rosto', frente: 'Frente', costas: 'Costas' };

function desenhar(f: Forma, i: number) {
  if (f.t === 'e') return <ellipse key={i} cx={f.cx} cy={f.cy} rx={f.rx} ry={f.ry} />;
  const transform = f.rot ? `rotate(${f.rot} ${f.x + f.w / 2} ${f.y})` : undefined;
  return <rect key={i} x={f.x} y={f.y} width={f.w} height={f.h} rx={f.rx ?? 8} transform={transform} />;
}

/** Centro aproximado (para o número de sessões). */
function centro(f: Forma): [number, number] {
  return f.t === 'e' ? [f.cx, f.cy] : [f.x + f.w / 2, f.y + f.h / 2];
}

export function nivelSessoes(n: number): number {
  return n <= 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : 3;
}

interface Props {
  /** Áreas marcadas (no modo escolher) ou em destaque (no modo ver). */
  marcadas?: string[];
  /** Sessões por área (tom). */
  contagem?: Record<string, number>;
  onTocar?: (area: string) => void;
  vistaInicial?: Vista;
  /** Texto do leitor de tela para o grupo. */
  rotulo: string;
}

export function MapaCorpo({ marcadas = [], contagem = {}, onTocar, vistaInicial, rotulo }: Props) {
  const inicial = vistaInicial ?? (marcadas.length ? AREAS.find(a => a.k === marcadas[0])?.vista[0] : undefined) ?? 'frente';
  const [vista, setVista] = useState<Vista>(inicial);

  return (
    <div className="mapa-corpo">
      <div className="mapa-vistas" role="tablist" aria-label="Vista">
        {(['rosto', 'frente', 'costas'] as Vista[]).map(v => (
          <button key={v} role="tab" aria-selected={vista === v} className={`mapa-vista${vista === v ? ' atual' : ''}`} onClick={() => setVista(v)}>{NOME_VISTA[v]}</button>
        ))}
      </div>
      <svg className={`mapa-svg mapa-${vista}`} viewBox={CAIXA[vista]} role="group" aria-label={`${rotulo}: ${NOME_VISTA[vista].toLowerCase()}`}>
        {FORMAS[vista].map(([k, formas]) => {
          // na figura do corpo, a cabeça resume o rosto e leva para a vista do rosto
          const cabeca = vista === 'frente' && k === 'rosto';
          const n = cabeca ? Math.max(0, ...AREAS.filter(a => a.vista.includes('rosto')).map(a => contagem[a.k] ?? 0)) : contagem[k] ?? 0;
          const marcada = cabeca ? marcadas.some(m => AREAS.find(a => a.k === m)?.vista.includes('rosto')) : marcadas.includes(k);
          const nome = cabeca ? 'Rosto' : nomeArea(k);
          const desc = cabeca ? `Rosto: abrir a vista do rosto${n ? `, até ${n} ${n === 1 ? 'sessão' : 'sessões'}` : ''}` : `${nome}${n ? `, ${n} ${n === 1 ? 'sessão' : 'sessões'}` : ''}`;
          const tocar = cabeca ? () => setVista('rosto') : onTocar ? () => onTocar(k) : null;
          const [cx, cy] = centro(formas[0]);
          const props = tocar
            ? {
              role: 'button', tabIndex: 0, 'aria-pressed': cabeca ? undefined : marcada, 'aria-label': desc,
              onClick: tocar,
              onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocar(); } },
            }
            : { 'aria-label': desc, role: 'img' };
          return (
            <g key={k} className={`mapa-area n${nivelSessoes(n)}${marcada ? ' marcada' : ''}${tocar ? ' tocavel' : ''}`} {...props}>
              <title>{desc}</title>
              {formas.map(desenhar)}
              {n > 0 && formas.length === 1 && k !== 'linha_alba' && (
                <text x={cx} y={cy} className="mapa-num" aria-hidden="true">{n}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
