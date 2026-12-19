'use client';
/**
 * Agenda: dia (linha do tempo) e semana (lista por dia, sem espremer sete colunas no celular).
 */
import { useState } from 'react';
import { useDados } from '@/cliente/api';
import { usePreferencia } from '@/cliente/preferencias';
import { useAgora, useApp } from '@/cliente/app';
import { rascunhoVazio } from '@/cliente/rascunho';
import { pxPorMinuto, useLargura } from '@/cliente/telas';
import { reais } from '@/lib/dinheiro';
import { lerDia } from '@/lib/dia';
import { totalLivre } from '@/lib/horarios';
import { diaEMes, diasEntre, duracaoTexto, hh, inicioSemana, nomeDoDia, paraLocal, rotuloDia, somarDias } from '@/lib/tempo';
import { plural } from '@/lib/texto';
import type { AtendimentoDTO, DiaDTO, SemanaDTO } from '@/lib/tipos';
import { AvisoSemInternet, Carregando, ErroTela } from '@/componentes/Estados';
import { Icone } from '@/componentes/Icone';
import { LinhaDoTempo } from '@/componentes/LinhaDoTempo';

type Modo = 'dia' | 'semana';
const MODOS: readonly Modo[] = ['dia', 'semana'];

export function TelaAgenda() {
  const { estado } = useApp();
  const agora = useAgora();
  const hoje = paraLocal(agora).data;
  const [modo, trocarModo] = usePreferencia<Modo>('agenda-modo', 'dia', MODOS);
  const [data, setData] = useState<string | null>(null);
  const atual = data ?? hoje;
  const passo = modo === 'dia' ? 1 : 7;
  const seg = inicioSemana(atual);
  const dom = somarDias(seg, 6);
  const titulo = modo === 'dia'
    ? nomeDoDia(atual)
    : seg.slice(5, 7) === dom.slice(5, 7) ? `${diaEMes(seg).replace(/ de .*/, '')} a ${diaEMes(dom)}` : `${diaEMes(seg)} a ${diaEMes(dom)}`;
  const ehAtual = modo === 'dia' ? atual === hoje : seg === inicioSemana(hoje);

  return (
    <div className="agenda">
      <div className="agenda-topo">
        <div className="alternar" role="group" aria-label="Ver por">
          <button className={modo === 'dia' ? 'ligado' : ''} aria-pressed={modo === 'dia'} onClick={() => trocarModo('dia')}>Dia</button>
          <button className={modo === 'semana' ? 'ligado' : ''} aria-pressed={modo === 'semana'} onClick={() => trocarModo('semana')}>Semana</button>
        </div>
        <div className="navegar">
          <button className="icon-btn" onClick={() => setData(somarDias(atual, -passo))} aria-label={modo === 'dia' ? 'Dia anterior' : 'Semana anterior'}><Icone nome="voltar" /></button>
          {!ehAtual && <button className="btn-texto" onClick={() => setData(null)}>Hoje</button>}
          <button className="icon-btn" onClick={() => setData(somarDias(atual, passo))} aria-label={modo === 'dia' ? 'Próximo dia' : 'Próxima semana'}><Icone nome="avancar" /></button>
        </div>
      </div>
      <h1 className="agenda-titulo">{titulo}</h1>
      {estado && (modo === 'dia'
        ? <AgendaDia data={atual} hoje={hoje} agoraMs={agora} />
        : <AgendaSemana inicio={seg} hoje={hoje} agoraMs={agora} onDia={d => { setData(d); trocarModo('dia'); }} />)}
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

function AgendaDia({ data, hoje, agoraMs }: { data: string; hoje: string; agoraMs: number }) {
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
  const { dados, erro, doCache, quando, recarregar } = useDados<SemanaDTO>(`/api/semana?inicio=${inicio}`);
  const abrirItem = useAbrirItens(inicio);
  if (!dados || dados.inicio !== inicio) return erro && !doCache ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando />;
  const agoraMin = paraLocal(agoraMs).min;
  return (
    <div className="semana-rolagem">
      {doCache && <AvisoSemInternet quando={quando} />}
      <div className="semana">
        {dados.dias.map(dia => {
          const dif = diasEntre(hoje, dia.data);
          type Linha = { tipo: 'a'; a: AtendimentoDTO; ini: number } | { tipo: 'c'; id: string; titulo: string; ini: number; fim: number; c: DiaDTO['compromissos'][number] } | { tipo: 'l'; ini: number; fim: number };
          const linhas: Linha[] = [
            ...dia.atendimentos.filter(a => a.status !== 'cancelado').map(a => ({ tipo: 'a' as const, a, ini: a.inicio })),
            ...dia.compromissos.filter(c => !c.livre).map(c => ({ tipo: 'c' as const, id: c.id, titulo: c.titulo, ini: c.inicio, fim: c.fim, c })),
            ...(dif >= 0 ? dia.livres.filter(([s, e]) => e - s >= 15 && (dif > 0 || e > agoraMin)).map(([s, e]) => ({ tipo: 'l' as const, ini: s, fim: e })) : []),
          ].sort((x, y) => x.ini - y.ini);
          const total = dia.atendimentos.filter(a => a.status !== 'cancelado' && a.status !== 'faltou').length;
          // dias que já passaram ficam só no resumo; tocar abre o dia inteiro
          const fechado = dif < 0;
          return (
            <section key={dia.data} className={`semana-dia${dif === 0 ? ' dia-hoje' : ''}${dif < 0 ? ' passado' : ''}`} aria-label={nomeDoDia(dia.data)}>
              <button className="semana-cab" onClick={() => onDia(dia.data)}>
                <span className="semana-nome">{rotuloDia(dia.data, hoje)}{dif === 0 || dif === 1 ? `, ${dia.data.slice(8)}` : ''}</span>
                <span className="semana-sub">{dia.especial ?? (!dia.expediente ? 'Folga' : resumoDia(dia, total))}</span>
              </button>
              {!fechado && linhas.length === 0 && dia.expediente && <p className="semana-vazio">Nada marcado.</p>}
              {!fechado && (
              <ul className="semana-lista">
                {linhas.map(l => {
                  if (l.tipo === 'l') return (
                    <li key={`l${l.ini}`}><button className="semana-item livre-item" onClick={() => abrirItem.livre(l.ini, l.fim, dia.data)} aria-label={`Livre das ${hh(l.ini)} às ${hh(l.fim)}. Marcar`}>
                      <span className="semana-hora">{hh(l.ini)}</span><span className="semana-texto">Livre até {hh(l.fim)}, {duracaoTexto(l.fim - l.ini)}</span><span className="livre-mais pequeno"><Icone nome="mais" /></span>
                    </button></li>
                  );
                  if (l.tipo === 'c') return (
                    <li key={l.id}><button className="semana-item google-item" onClick={() => abrir({ tipo: 'compromisso', compromisso: l.c, data: dia.data })}>
                      <span className="semana-hora">{hh(l.ini)}</span><span className="semana-texto"><span className="semana-quem">{l.titulo}</span><span className="semana-proc">Google, até {hh(l.fim)}</span></span>
                    </button></li>
                  );
                  const a = l.a;
                  const st = a.status === 'finalizado' ? 'feito' : a.status === 'faltou' ? 'faltou' : a.status === 'em_atendimento' ? 'atual' : 'marcado';
                  return (
                    <li key={a.id}><button className={`semana-item st-${st}`} onClick={() => abrirItem.atendimento(a)}>
                      <span className="semana-hora">{hh(a.inicio)}</span>
                      <span className="semana-texto"><span className="semana-quem">{a.cliente}</span><span className="semana-proc">{a.rotulo}, {a.fim - a.inicio} min</span></span>
                      {a.status === 'faltou' && <span className="semana-selo">faltou</span>}
                      {a.status === 'em_atendimento' && <span className="semana-selo selo-agora">agora</span>}
                      {a.status === 'finalizado' && <span className="semana-check"><Icone nome="check" /></span>}
                    </button></li>
                  );
                })}
              </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
