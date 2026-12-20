'use client';
/**
 * Mês em grade (segunda a domingo), como no Google Agenda: em cada dia, o que tem marcado em ordem de
 * horário (clientes e compromissos do Google) e quanto ainda sobra livre. Tocar no dia abre o dia.
 */
import { totalLivre } from '@/lib/horarios';
import { diasEntre, duracaoTexto, hh, nomeDoDia, partesData } from '@/lib/tempo';
import { plural, primeiroNome } from '@/lib/texto';
import type { DiaDTO } from '@/lib/tipos';

const SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

interface Props {
  mes: string;
  dias: DiaDTO[];
  hoje: string;
  agoraMin: number;
  /** Quantos itens cabem em cada dia antes do "+N". */
  maxItens: number;
  onDia: (data: string) => void;
}

export function GradeMes({ mes, dias, hoje, agoraMin, maxItens, onDia }: Props) {
  const semanas: DiaDTO[][] = [];
  for (let i = 0; i < dias.length; i += 7) semanas.push(dias.slice(i, i + 7));
  return (
    <div className="gm" role="grid" aria-label="Mês">
      <div className="gm-cab" role="row">
        {SEMANA.map(s => <span key={s} role="columnheader">{s}</span>)}
      </div>
      <div className="gm-semanas" style={{ gridTemplateRows: `repeat(${semanas.length}, minmax(0, 1fr))` }}>
        {semanas.map(sem => (
          <div key={sem[0].data} className="gm-semana" role="row">
            {sem.map(dia => {
              const dif = diasEntre(hoje, dia.data);
              const fora = dia.data.slice(0, 7) !== mes.slice(0, 7);
              type Item = { id: string; ini: number; texto: string; tipo: 'a' | 'c'; st?: string };
              const itens: Item[] = [
                ...dia.atendimentos.filter(a => a.status !== 'cancelado').map(a => ({
                  id: a.id, ini: a.inicio, texto: primeiroNome(a.cliente), tipo: 'a' as const,
                  st: a.status === 'finalizado' ? 'feito' : a.status === 'faltou' ? 'faltou' : 'marcado',
                })),
                ...dia.compromissos.filter(c => !c.livre).map(c => ({ id: c.id, ini: c.inicio, texto: c.titulo, tipo: 'c' as const })),
              ].sort((x, y) => x.ini - y.ini);
              const livres = dif < 0 ? [] : dia.livres
                .map(([s, e]) => [dif === 0 ? Math.max(s, Math.ceil(agoraMin / 5) * 5) : s, e] as [number, number])
                .filter(([s, e]) => e - s >= Math.max(15, dia.menor || 15));
              const livre = totalLivre(livres);
              const nAt = dia.atendimentos.filter(a => a.status !== 'cancelado').length;
              const sobra = itens.length - maxItens;
              const rotulo = [
                nomeDoDia(dia.data),
                dia.especial,
                !dia.expediente ? 'folga' : null,
                nAt ? `${nAt} ${plural(nAt, 'atendimento', 'atendimentos')}` : null,
                itens.length - nAt ? `${itens.length - nAt} do Google` : null,
                livre ? `${duracaoTexto(livre)} livre` : null,
              ].filter(Boolean).join(', ');
              return (
                <button key={dia.data} role="gridcell" onClick={() => onDia(dia.data)} aria-label={rotulo}
                  className={`gm-dia${dif === 0 ? ' hoje' : ''}${dif < 0 ? ' passado' : ''}${fora ? ' fora' : ''}${!dia.expediente ? ' folga' : ''}`}>
                  <span className="gm-num">{partesData(dia.data)[2]}</span>
                  {dia.especial && <span className="gm-esp">{dia.especial}</span>}
                  <span className="gm-itens" aria-hidden="true">
                    {itens.slice(0, maxItens).map(it => (
                      <span key={it.id} className={`gm-item ${it.tipo === 'c' ? 'gm-google' : `gm-atend st-${it.st}`}`}>
                        <span className="gm-item-hora">{hh(it.ini)}</span> {it.texto}
                      </span>
                    ))}
                    {sobra > 0 && <span className="gm-mais">+{sobra}</span>}
                  </span>
                  {livre > 0 && <span className="gm-livre" aria-hidden="true">{duracaoTexto(livre)}<span className="gm-livre-txt"> livre</span></span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
