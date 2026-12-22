'use client';
/**
 * Comparar duas fotos da mesma área: lado a lado ou uma sobre a outra com a linha que desliza.
 * Começa com a primeira e a última foto da área; dá para trocar qualquer uma das duas.
 */
import { useRef, useState } from 'react';
import { useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { urlFoto } from '@/cliente/evolucao';
import { nomeArea } from '@/lib/evolucao';
import { dataCurta, diasEntre } from '@/lib/tempo';
import { primeiroNome } from '@/lib/texto';
import type { EvolucaoDTO, FotoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';

function tempoEntre(a: string, b: string): string {
  const d = Math.abs(diasEntre(a, b));
  if (d < 1) return 'no mesmo dia';
  if (d < 60) return `${d} ${d === 1 ? 'dia' : 'dias'} depois`;
  const m = Math.round(d / 30);
  return `${m} ${m === 1 ? 'mês' : 'meses'} depois`;
}

export function FolhaComparar({ clienteId, area: areaInicial }: { clienteId: string; area?: string | null }) {
  const { fechar } = useApp();
  const { dados: evo } = useDados<EvolucaoDTO>(`/api/clientes/${clienteId}/evolucao`);
  const [area, setArea] = useState<string | null>(areaInicial ?? null);
  const [antesId, setAntesId] = useState<string | null>(null);
  const [depoisId, setDepoisId] = useState<string | null>(null);
  const [modo, setModo] = useState<'deslizar' | 'lado'>('deslizar');
  const [escolhendo, setEscolhendo] = useState<'antes' | 'depois' | null>(null);

  if (!evo) return <Folha titulo="Comparar" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;
  const nome = primeiroNome(evo.nome);
  const porArea = new Map<string, FotoDTO[]>();
  for (const f of [...evo.fotos].reverse()) porArea.set(f.area, [...(porArea.get(f.area) ?? []), f]);
  const comDuas = [...porArea.entries()].filter(([, fs]) => fs.length >= 2).map(([k]) => k);
  const a = area && porArea.has(area) ? area : comDuas[0] ?? null;
  const fotos = a ? porArea.get(a)! : [];

  if (!a || fotos.length < 2) {
    return (
      <Folha titulo={`Comparar: ${nome}`} onFechar={fechar}>
        <p className="secao-vazia">Para comparar, tire pelo menos duas fotos da mesma área em dias diferentes.</p>
      </Folha>
    );
  }
  const antes = fotos.find(f => f.id === antesId) ?? fotos[0];
  const depois = fotos.find(f => f.id === depoisId) ?? fotos[fotos.length - 1];

  return (
    <Folha titulo={`${nomeArea(a)}: ${nome}`} onFechar={fechar} classe="folha-comparar">
      {comDuas.length > 1 && (
        <div className="chips-linha comparar-areas" role="group" aria-label="Área">
          {comDuas.map(k => <button key={k} className={`chip pequeno${k === a ? ' ligado' : ''}`} aria-pressed={k === a} onClick={() => { setArea(k); setAntesId(null); setDepoisId(null); }}>{nomeArea(k)}</button>)}
        </div>
      )}
      <div className="segmentado" role="tablist" aria-label="Jeito de comparar">
        <button role="tab" aria-selected={modo === 'deslizar'} className={modo === 'deslizar' ? 'ligado' : ''} onClick={() => setModo('deslizar')}>Deslizar</button>
        <button role="tab" aria-selected={modo === 'lado'} className={modo === 'lado' ? 'ligado' : ''} onClick={() => setModo('lado')}>Lado a lado</button>
      </div>

      {modo === 'deslizar' ? <Deslizar key={`${antes.id}${depois.id}`} antes={antes} depois={depois} /> : (
        <div className="comparar-lado">
          {[antes, depois].map((f, i) => (
            <figure key={f.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urlFoto(f.id)} alt={`${i ? 'Depois' : 'Antes'}, ${dataCurta(f.data)}`} />
              <figcaption>{i ? 'Depois' : 'Antes'}, {dataCurta(f.data)}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <p className="comparar-tempo">{dataCurta(antes.data)} e {dataCurta(depois.data)}, {tempoEntre(antes.data, depois.data)}.</p>

      <div className="comparar-trocar">
        <button className="btn-secundario" onClick={() => setEscolhendo(escolhendo === 'antes' ? null : 'antes')} aria-expanded={escolhendo === 'antes'}>Trocar a de antes</button>
        <button className="btn-secundario" onClick={() => setEscolhendo(escolhendo === 'depois' ? null : 'depois')} aria-expanded={escolhendo === 'depois'}>Trocar a de depois</button>
      </div>
      {escolhendo && (
        <ul className="fotos-grade pequena" aria-label={`Escolher a foto de ${escolhendo}`}>
          {fotos.map(f => {
            const atual = (escolhendo === 'antes' ? antes : depois).id === f.id;
            return (
              <li key={f.id}>
                <button className={`foto-mini${atual ? ' atual' : ''}`} aria-pressed={atual}
                  onClick={() => { if (escolhendo === 'antes') setAntesId(f.id); else setDepoisId(f.id); setEscolhendo(null); }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urlFoto(f.id, true)} alt="" loading="lazy" />
                  <span>{dataCurta(f.data)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Folha>
  );
}

/** As duas fotos uma sobre a outra; a linha mostra a de depois de um lado e a de antes do outro. */
function Deslizar({ antes, depois }: { antes: FotoDTO; depois: FotoDTO }) {
  const [pos, setPos] = useState(50);
  const caixa = useRef<HTMLDivElement>(null);
  const arrastando = useRef(false);
  const mover = (x: number) => {
    const r = caixa.current?.getBoundingClientRect();
    if (r) setPos(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100)));
  };
  return (
    <div className="deslizar" ref={caixa} style={{ aspectRatio: `${antes.largura} / ${antes.altura}` }}
      onPointerDown={e => { arrastando.current = true; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); mover(e.clientX); }}
      onPointerMove={e => { if (arrastando.current) mover(e.clientX); }}
      onPointerUp={() => { arrastando.current = false; }} onPointerCancel={() => { arrastando.current = false; }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="deslizar-img" src={urlFoto(depois.id)} alt={`Depois, ${dataCurta(depois.data)}`} draggable={false} />
      <div className="deslizar-antes" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="deslizar-img" src={urlFoto(antes.id)} alt={`Antes, ${dataCurta(antes.data)}`} draggable={false} />
      </div>
      <span className="deslizar-rotulo esq" aria-hidden="true">Antes</span>
      <span className="deslizar-rotulo dir" aria-hidden="true">Depois</span>
      <div className="deslizar-linha" style={{ left: `${pos}%` }} aria-hidden="true"><span /></div>
      <input className="deslizar-range" type="range" min={0} max={100} value={Math.round(pos)} onChange={e => setPos(Number(e.target.value))}
        aria-label="Linha entre antes e depois" aria-valuetext={`${Math.round(pos)}% antes`} />
    </div>
  );
}
