'use client';
/**
 * Agenda: dia (linha do tempo), semana (grade como no Google Agenda) e mês.
 * Passar o dedo para o lado (ou as setas do teclado) vai para o próximo dia, semana ou mês.
 */
import { useState } from 'react';
import { useDados } from '@/cliente/api';
import { useDeslizar } from '@/cliente/gestos';
import { usePreferencia } from '@/cliente/preferencias';
import { useAgora, useApp } from '@/cliente/app';
import { rascunhoVazio } from '@/cliente/rascunho';
import { pxPorMinuto, useLargura } from '@/cliente/telas';
import { reais } from '@/lib/dinheiro';
import { lerDia } from '@/lib/dia';
import { totalLivre } from '@/lib/horarios';
import { diaCurto, diaEMes, duracaoTexto, hh, inicioSemana, nomeDoDia, nomeDoMes, paraLocal, partesData, somarDias } from '@/lib/tempo';
import { plural } from '@/lib/texto';
import type { AtendimentoDTO, DiaDTO, MesDTO, SemanaDTO } from '@/lib/tipos';
import { AvisoSemInternet, Carregando, ErroTela } from '@/componentes/Estados';
import { GradeMes } from '@/componentes/GradeMes';
import { GradeSemana } from '@/componentes/GradeSemana';
import { Icone } from '@/componentes/Icone';
import { LinhaDoTempo } from '@/componentes/LinhaDoTempo';

type Modo = 'dia' | 'semana' | 'mes';
const MODOS: readonly Modo[] = ['dia', 'semana', 'mes'];
const NOMES: Record<Modo, string> = { dia: 'Dia', semana: 'Semana', mes: 'Mês' };

/** Mesmo dia no mês ao lado (31 de janeiro + 1 mês = 28 de fevereiro). */
export function somarMeses(data: string, n: number): string {
  const [a, m, d] = partesData(data);
  const total = a * 12 + (m - 1) + n;
  const ano = Math.floor(total / 12), mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

export function TelaAgenda() {
  const { estado } = useApp();
  const agora = useAgora();
  const hoje = paraLocal(agora).data;
  const [modo, trocarModo] = usePreferencia<Modo>('agenda-modo', 'semana', MODOS);
  const [data, setData] = useState<string | null>(null);
  const [direcao, setDirecao] = useState<'' | 'esq' | 'dir'>('');
  const atual = data ?? hoje;
  const seg = inicioSemana(atual);
  const dom = somarDias(seg, 6);
  const [, mesN] = partesData(atual);
  const titulo = modo === 'dia'
    ? nomeDoDia(atual)
    : modo === 'mes' ? `${nomeDoMes(mesN).replace(/^./, c => c.toUpperCase())} de ${atual.slice(0, 4)}`
    : seg.slice(5, 7) === dom.slice(5, 7) ? `${diaEMes(seg).replace(/ de .*/, '')} a ${diaEMes(dom)}` : `${diaEMes(seg)} a ${diaEMes(dom)}`;
  const abrev = (d: string) => nomeDoMes(partesData(d)[1]).slice(0, 3);
  const num = (d: string) => partesData(d)[2];
  const tituloCurto = modo === 'dia'
    ? `${diaCurto(atual)}, ${num(atual)} ${abrev(atual)}`
    : modo === 'mes' ? `${nomeDoMes(mesN).replace(/^./, c => c.toUpperCase())} ${atual.slice(0, 4)}`
    : abrev(seg) === abrev(dom) ? `${num(seg)} a ${num(dom)} ${abrev(dom)}` : `${num(seg)} ${abrev(seg)} a ${num(dom)} ${abrev(dom)}`;
  const ehAtual = modo === 'dia' ? atual === hoje : modo === 'semana' ? seg === inicioSemana(hoje) : atual.slice(0, 7) === hoje.slice(0, 7);
  const ir = (n: number) => {
    setDirecao(n > 0 ? 'esq' : 'dir');
    setData(modo === 'dia' ? somarDias(atual, n) : modo === 'semana' ? somarDias(atual, 7 * n) : somarMeses(atual, n));
  };
  const area = useDeslizar<HTMLDivElement>(() => ir(-1), () => ir(1));
  const rotulos = modo === 'dia' ? ['Dia anterior', 'Próximo dia'] : modo === 'semana' ? ['Semana anterior', 'Próxima semana'] : ['Mês anterior', 'Próximo mês'];
  const abrirDia = (d: string) => { setDirecao(''); setData(d); trocarModo('dia'); };

  return (
    <div className="agenda" ref={area}>
      <div className="agenda-topo">
        <div className="agenda-nav">
          <button className="icon-btn" onClick={() => ir(-1)} aria-label={rotulos[0]}><Icone nome="voltar" /></button>
          <button className="icon-btn" onClick={() => ir(1)} aria-label={rotulos[1]}><Icone nome="avancar" /></button>
          <h1 className="agenda-titulo" aria-label={titulo}><span className="t-longo" aria-hidden="true">{titulo}</span><span className="t-curto" aria-hidden="true">{tituloCurto}</span></h1>
          {!ehAtual && <button className="btn-texto" onClick={() => { setDirecao(''); setData(null); }}>Hoje</button>}
        </div>
        <div className="alternar" role="group" aria-label="Ver por">
          {MODOS.map(m => (
            <button key={m} className={modo === m ? 'ligado' : ''} aria-pressed={modo === m} onClick={() => { setDirecao(''); trocarModo(m); }}>{NOMES[m]}</button>
          ))}
        </div>
      </div>
      {estado && (
        <div key={`${modo}:${modo === 'dia' ? atual : modo === 'semana' ? seg : atual.slice(0, 7)}`} className={`agenda-conteudo${direcao ? ` entra-${direcao}` : ''}`}>
          {modo === 'dia' && <AgendaDia data={atual} hoje={hoje} agoraMs={agora} />}
          {modo === 'semana' && <AgendaSemana inicio={seg} hoje={hoje} agoraMs={agora} onDia={abrirDia} />}
          {modo === 'mes' && <AgendaMes referencia={atual} hoje={hoje} agoraMs={agora} onDia={abrirDia} />}
        </div>
      )}
    </div>
  );
}

function useAbrirItens(data: string) {
  const { abrir, setRascunho } = useApp();
  return {
    atendimento: (a: AtendimentoDTO) => abrir(a.status === 'em_atendimento' ? { tipo: 'finalizar', id: a.id } : { tipo: 'detalhe', id: a.id }),
    livre: (s: number, e: number, d = data) => { setRascunho(rascunhoVazio({ espaco: { data: d, inicio: s, fim: e } })); abrir({ tipo: 'marcar' }); },
  };
}

export function AgendaDia({ data, hoje, agoraMs }: { data: string; hoje: string; agoraMs: number }) {
  const { abrir } = useApp();
  const { dados: dia, erro, doCache, quando, recarregar } = useDados<DiaDTO>(`/api/dia?data=${data}`);
  const largura = useLargura();
  const abrirItem = useAbrirItens(data);
  if (!dia || dia.data !== data) return erro && !doCache ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando />;
  const agoraMin = data === hoje ? paraLocal(agoraMs).min : null;
  const leitura = lerDia(dia.atendimentos, agoraMin ?? (dia.passado ? 1e9 : -1));
  return (
    <>
      <div className="agenda-resumo">
        {dia.especial && <p className="especial">{dia.especial}{dia.expediente ? `, ${hh(dia.expediente.abre)} às ${hh(dia.expediente.fecha)}` : ''}</p>}
        {dia.diaInteiro.length > 0 && <p className="dia-inteiro">Dia todo no Google: {dia.diaInteiro.map(d => d.titulo).join(', ')}</p>}
        <p className="resumo">{resumoDia(dia, leitura.total)}</p>
        {doCache && <AvisoSemInternet quando={quando} />}
      </div>
      {!dia.expediente && dia.atendimentos.length === 0 && dia.compromissos.length === 0 ? (
        <div className="vazio-dia"><p>Folga.</p></div>
      ) : (
        <LinhaDoTempo
          dia={dia} agoraMin={agoraMin} px={pxPorMinuto(largura)} leitura={agoraMin != null ? leitura : null}
          rotulo={`Linha do tempo de ${nomeDoDia(data)}`}
          onAtendimento={abrirItem.atendimento}
          onCompromisso={c => abrir({ tipo: 'compromisso', compromisso: c, data })}
          onLivre={([s, e]) => abrirItem.livre(s, e)}
        />
      )}
    </>
  );
}

function resumoDia(dia: DiaDTO, total: number): string {
  if (!dia.expediente && total === 0) return 'Folga';
  const partes = [total ? `${total} ${plural(total, 'atendimento', 'atendimentos')}` : 'Nenhum atendimento'];
  const livre = totalLivre(dia.livres);
  if (!dia.passado && livre > 0) partes.push(`${duracaoTexto(livre)} livre`);
  if (dia.passado) {
    const recebido = dia.atendimentos.filter(a => a.status === 'finalizado' && a.pago).reduce((t, a) => t + (a.valor ?? a.preco), 0);
    if (recebido) partes.push(`${reais(recebido)} recebido`);
  }
  return partes.join(', ');
}

function AgendaSemana({ inicio, hoje, agoraMs, onDia }: { inicio: string; hoje: string; agoraMs: number; onDia: (d: string) => void }) {
  const { abrir } = useApp();
  const largura = useLargura();
  const { dados, erro, doCache, quando, recarregar } = useDados<SemanaDTO>(`/api/semana?inicio=${inicio}`);
  const abrirItem = useAbrirItens(inicio);
  if (!dados || dados.inicio !== inicio) return erro && !doCache ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando />;
  return (
    <>
      {doCache && <div className="agenda-resumo"><AvisoSemInternet quando={quando} /></div>}
      <GradeSemana
        dias={dados.dias} hoje={hoje} agoraMin={paraLocal(agoraMs).min}
        px={largura >= 1000 ? 1.2 : largura >= 600 ? 1.1 : 0.9}
        onDia={onDia}
        onAtendimento={abrirItem.atendimento}
        onCompromisso={(c, data) => abrir({ tipo: 'compromisso', compromisso: c, data })}
        onLivre={(d, s, e) => abrirItem.livre(s, e, d)}
      />
    </>
  );
}

function AgendaMes({ referencia, hoje, agoraMs, onDia }: { referencia: string; hoje: string; agoraMs: number; onDia: (d: string) => void }) {
  const largura = useLargura();
  const ref = `${referencia.slice(0, 7)}-01`;
  const { dados, erro, doCache, quando, recarregar } = useDados<MesDTO>(`/api/mes?ref=${ref}`);
  if (!dados || dados.mes !== ref) return erro && !doCache ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando />;
  return (
    <>
      {doCache && <div className="agenda-resumo"><AvisoSemInternet quando={quando} /></div>}
      <GradeMes mes={dados.mes} dias={dados.dias} hoje={hoje} agoraMin={paraLocal(agoraMs).min} maxItens={largura >= 1000 ? 4 : largura >= 600 ? 3 : 2} onDia={onDia} />
    </>
  );
}
