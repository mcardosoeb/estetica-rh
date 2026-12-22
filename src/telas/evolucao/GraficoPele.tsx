'use client';
/**
 * Evolução das notas da pele: uma linha pequena por item (mesma escala de 0 a 5), com a primeira e a última nota escritas.
 * O título é a conclusão. Cada ponto mostra a nota ao passar o dedo, o mouse ou o teclado; "Ver em tabela" mostra tudo.
 */
import { useState } from 'react';
import { resumoEvolucaoPele, ROTULO_NOTA, CRITERIOS_PELE } from '@/lib/evolucao';
import { dataCurta } from '@/lib/tempo';
import type { AvaliacaoDTO } from '@/lib/tipos';

const L = 220, A = 56, M = 8;

function conclusao(linhas: ReturnType<typeof resumoEvolucaoPele>): string {
  const comDuas = linhas.filter(l => l.pontos.length >= 2);
  if (!comDuas.length) return 'Primeira avaliação da pele';
  const melhorou = comDuas.filter(l => l.ultima < l.primeira).sort((a, b) => (b.primeira - b.ultima) - (a.primeira - a.ultima));
  const piorou = comDuas.filter(l => l.ultima > l.primeira);
  if (melhorou.length && !piorou.length) return `${melhorou[0].nome} caiu de ${melhorou[0].primeira} para ${melhorou[0].ultima}${melhorou.length > 1 ? `, e mais ${melhorou.length - 1} ${melhorou.length - 1 === 1 ? 'item melhorou' : 'itens melhoraram'}` : ''}`;
  if (melhorou.length && piorou.length) return `${melhorou.length} ${melhorou.length === 1 ? 'item melhorou' : 'itens melhoraram'}, ${piorou.length} ${piorou.length === 1 ? 'piorou' : 'pioraram'}`;
  if (piorou.length) return `${piorou[0].nome} subiu de ${piorou[0].primeira} para ${piorou[0].ultima}`;
  return 'Notas iguais às da primeira avaliação';
}

export function GraficoPele({ avaliacoes }: { avaliacoes: AvaliacaoDTO[] }) {
  const [tabela, setTabela] = useState(false);
  const [dica, setDica] = useState<{ k: string; i: number } | null>(null);
  const linhas = resumoEvolucaoPele(avaliacoes);
  if (!linhas.length) return null;
  const datas = [...new Set(avaliacoes.map(a => a.data))].sort();
  const x = (d: string) => datas.length === 1 ? L / 2 : M + ((L - 2 * M) * datas.indexOf(d)) / (datas.length - 1);
  const y = (n: number) => M + ((A - 2 * M) * (5 - n)) / 5;
  const ordem = [...avaliacoes].sort((a, b) => a.data.localeCompare(b.data));

  return (
    <figure className="grafico-pele">
      <figcaption>
        <span className="grafico-titulo">{conclusao(linhas)}</span>
        <span className="grafico-sub">Notas de 0 (nada) a 5 (muito). Mais baixo é melhor. {datas.length} {datas.length === 1 ? 'avaliação' : 'avaliações'}, de {dataCurta(datas[0])} a {dataCurta(datas[datas.length - 1])}.</span>
      </figcaption>
      {tabela ? (
        <div className="tabela-rolagem">
          <table className="tabela-dados">
            <thead><tr><th scope="col">Data</th>{CRITERIOS_PELE.filter(c => linhas.some(l => l.k === c.k)).map(c => <th key={c.k} scope="col">{c.nome}</th>)}</tr></thead>
            <tbody>
              {ordem.map(a => (
                <tr key={a.id}><th scope="row">{dataCurta(a.data)}</th>{CRITERIOS_PELE.filter(c => linhas.some(l => l.k === c.k)).map(c => <td key={c.k}>{a.notas[c.k] ?? '–'}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="pele-linhas">
          {linhas.map(l => {
            const caiu = l.pontos.length >= 2 && l.ultima < l.primeira;
            const subiu = l.pontos.length >= 2 && l.ultima > l.primeira;
            return (
              <li key={l.k} className="pele-linha">
                <span className="pele-nome">{l.nome}</span>
                <svg viewBox={`0 0 ${L} ${A}`} className="pele-svg" role="img"
                  aria-label={`${l.nome}: ${l.pontos.map(p => `${dataCurta(p.data)} nota ${p.nota}`).join(', ')}`}>
                  <line x1={M} x2={L - M} y1={y(0)} y2={y(0)} className="pele-base" />
                  {l.pontos.length > 1 && <polyline className="pele-traco" points={l.pontos.map(p => `${x(p.data)},${y(p.nota)}`).join(' ')} />}
                  {l.pontos.map((p, i) => {
                    const ativo = dica?.k === l.k && dica.i === i;
                    return (
                      <g key={p.data} tabIndex={0} className="pele-ponto" role="img" aria-label={`${dataCurta(p.data)}: ${p.nota}, ${ROTULO_NOTA[p.nota]}`}
                        onPointerEnter={() => setDica({ k: l.k, i })} onPointerLeave={() => setDica(null)} onFocus={() => setDica({ k: l.k, i })} onBlur={() => setDica(null)}>
                        <circle cx={x(p.data)} cy={y(p.nota)} r={12} className="pele-alvo" />
                        <circle cx={x(p.data)} cy={y(p.nota)} r={ativo ? 5.5 : 4} className="pele-marca" />
                        {ativo && <text x={Math.min(L - 40, Math.max(40, x(p.data)))} y={y(p.nota) > A / 2 ? y(p.nota) - 10 : y(p.nota) + 18} className="pele-dica">{dataCurta(p.data)}: {p.nota}</text>}
                      </g>
                    );
                  })}
                </svg>
                <span className={`pele-valor${caiu ? ' caiu' : subiu ? ' subiu' : ''}`}>
                  {l.pontos.length >= 2 ? <>{l.primeira} <span aria-hidden="true">→</span><span className="so-leitor">para</span> <b>{l.ultima}</b></> : <b>{l.ultima}</b>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <button className="link-btn pequeno" onClick={() => setTabela(t => !t)}>{tabela ? 'Ver em gráfico' : 'Ver em tabela'}</button>
    </figure>
  );
}
