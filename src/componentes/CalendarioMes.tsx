'use client';
/**
 * Calendário pequeno do mês, no painel de Hoje: cada dia com uma bolinha clara dizendo quantos atendimentos
 * estão marcados. Tocar num dia abre a agenda daquele dia.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useDados } from '@/cliente/api';
import type { ContagemMesDTO } from '@/lib/tipos';
import { inicioSemana, nomeDoDia, nomeDoMes, partesData, somarDias, somarMeses } from '@/lib/tempo';
import { plural } from '@/lib/texto';
import { Icone } from './Icone';

const SEMANA = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
const SEMANA_NOME = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

export function CalendarioMes({ hoje, onAbrir }: { hoje: string; onAbrir?: () => void }) {
  const router = useRouter();
  const [ref, setRef] = useState(`${hoje.slice(0, 7)}-01`);
  const { dados } = useDados<ContagemMesDTO>(`/api/contagem?ref=${ref}`);
  const [ano, mes] = partesData(ref);
  const ultimo = somarDias(`${somarDias(ref, 32).slice(0, 7)}-01`, -1);
  const dias: string[] = [];
  for (let d = inicioSemana(ref); d <= somarDias(inicioSemana(ultimo), 6); d = somarDias(d, 1)) dias.push(d);
  const abrirDia = (d: string) => {
    onAbrir?.();
    router.push(`/agenda?dia=${d}`);
  };
  const nomeMes = `${nomeDoMes(mes).replace(/^./, c => c.toUpperCase())} de ${ano}`;
  return (
    <section className="cal" aria-label={`Calendário de ${nomeMes}`}>
      <div className="cal-cab">
        <h2 className="cal-titulo">{nomeMes}</h2>
        <button className="icon-btn" onClick={() => setRef(somarMeses(ref, -1))} aria-label="Mês anterior"><Icone nome="voltar" /></button>
        <button className="icon-btn" onClick={() => setRef(somarMeses(ref, 1))} aria-label="Próximo mês"><Icone nome="avancar" /></button>
      </div>
      <div className="cal-grade">
        {SEMANA.map((s, i) => <span key={i} className="cal-sem" title={SEMANA_NOME[i]} aria-hidden="true">{s}</span>)}
        {dias.map(d => {
          const fora = d.slice(0, 7) !== ref.slice(0, 7);
          if (fora) return <span key={d} className="cal-vazio" aria-hidden="true" />;
          const n = dados?.mes === ref ? dados.dias[d] ?? 0 : 0;
          return (
            <button key={d} className={`cal-dia${d === hoje ? ' hoje' : ''}${d < hoje ? ' passado' : ''}`} onClick={() => abrirDia(d)}
              aria-label={`${nomeDoDia(d)}${n ? `, ${n} ${plural(n, 'atendimento', 'atendimentos')}` : ''}. Abrir o dia`}>
              <span className="cal-num">{partesData(d)[2]}</span>
              {n > 0 && <span className="cal-n" aria-hidden="true">{n}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
