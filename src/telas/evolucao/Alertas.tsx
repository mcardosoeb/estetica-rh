'use client';
/** Alertas da ficha de saúde. Vermelho: em geral não fazer. Âmbar: conferir antes. Quem decide é ela. */
import type { Alerta } from '@/lib/evolucao';
import { Icone } from '@/componentes/Icone';

export function Alertas({ alertas, compacto = false, semFicha = false }: { alertas: Alerta[]; compacto?: boolean; semFicha?: boolean }) {
  if (semFicha) {
    return <p className="alertas-sem-ficha">Sem ficha de saúde. Preencha antes da primeira sessão.</p>;
  }
  if (!alertas.length) return null;
  const evitar = alertas.filter(a => a.nivel === 'evitar');
  return (
    <section className={`alertas${evitar.length ? ' tem-evitar' : ''}${compacto ? ' compacto' : ''}`} aria-label="Alertas da ficha de saúde">
      <ul>
        {alertas.map(a => (
          <li key={a.k} className={`alerta-item ${a.nivel}`}>
            <Icone nome="alerta" />
            <span>
              <b>{a.texto}</b>{a.detalhe ? `: ${a.detalhe}` : ''}
              <span className="so-leitor">{a.nivel === 'evitar' ? ' (em geral, não fazer)' : ' (conferir antes)'}</span>
            </span>
          </li>
        ))}
      </ul>
      {!compacto && <p className="alertas-nota">{evitar.length ? 'Em vermelho, o que costuma impedir o procedimento. ' : ''}Os alertas lembram; a decisão é sua.</p>}
    </section>
  );
}
