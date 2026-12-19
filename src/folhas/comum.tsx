'use client';
/** Pedaços usados em várias folhas. */
import { hh } from '@/lib/tempo';

/** "14:30" <-> minutos. */
export function paraHora(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function deHora(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]), mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}

export function CamposHorario({ inicio, fim, onInicio, onFim }: { inicio: number; fim: number; onInicio: (m: number) => void; onFim: (m: number) => void }) {
  return (
    <div className="campos-horario">
      <label>
        <span>Começou</span>
        <input type="time" step={60} value={paraHora(inicio)} onChange={e => { const m = deHora(e.target.value); if (m != null) onInicio(m); }} />
      </label>
      <label>
        <span>Terminou</span>
        <input type="time" step={60} value={paraHora(fim)} onChange={e => { const m = deHora(e.target.value); if (m != null) onFim(m); }} />
      </label>
      <p className="campos-nota">{fim > inicio ? `${Math.round(fim - inicio)} min` : 'O fim precisa ser depois do início.'} ({hh(inicio)} às {hh(fim)})</p>
    </div>
  );
}
