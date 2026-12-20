'use client';
/**
 * A linha do tempo do dia: proporcional ao tempo, mas nenhum atendimento menor que a área de toque.
 * Espaços livres futuros viram botões de marcar; trechos vazios que já passaram encolhem.
 */
import { useEffect, useMemo, useRef } from 'react';
import { reais } from '@/lib/dinheiro';
import type { LeituraDia } from '@/lib/dia';
import type { Intervalo } from '@/lib/horarios';
import { montarLinha, type ItemLinha } from '@/lib/linhaDoTempo';
import { duracaoTexto, hh } from '@/lib/tempo';
import { nomeCurto } from '@/lib/texto';
import type { AtendimentoDTO, CompromissoDTO, DiaDTO } from '@/lib/tipos';
import { Icone } from './Icone';

type Item =
  | (ItemLinha & { tipo: 'atendimento'; a: AtendimentoDTO })
  | (ItemLinha & { tipo: 'compromisso'; c: CompromissoDTO })
  | (ItemLinha & { tipo: 'almoco' });

interface Props {
  dia: DiaDTO;
  /** Minuto atual (só para hoje). */
  agoraMin: number | null;
  px: number;
  leitura?: LeituraDia<AtendimentoDTO> | null;
  rotulo: string;
  onAtendimento: (a: AtendimentoDTO) => void;
  onCompromisso: (c: CompromissoDTO) => void;
  onLivre: (l: Intervalo) => void;
  /** Rolar até o agora (ou até o primeiro atendimento) ao abrir. */
  rolarAoAbrir?: boolean;
}

export function LinhaDoTempo({ dia, agoraMin, px, leitura, rotulo, onAtendimento, onCompromisso, onLivre, rolarAoAbrir = true }: Props) {
  const rolagem = useRef<HTMLDivElement>(null);
  const jaRolou = useRef<string | null>(null);

  const linha = useMemo(() => {
    const itens: Item[] = [];
    for (const a of dia.atendimentos) if (a.status !== 'cancelado') itens.push({ id: a.id, tipo: 'atendimento', inicio: a.inicio, fim: Math.max(a.fim, a.inicio + 5), a });
    for (const c of dia.compromissos) if (!c.livre) itens.push({ id: c.id, tipo: 'compromisso', inicio: c.inicio, fim: c.fim, c });
    const exp = dia.expediente;
    if (exp?.almoco) itens.push({ id: 'almoco', tipo: 'almoco', inicio: exp.almoco[0], fim: exp.almoco[1] });
    const inicios = itens.map(i => i.inicio);
    const fins = itens.map(i => i.fim);
    const de = Math.min(exp?.abre ?? 9 * 60, ...inicios);
    const ate = Math.max(exp?.fecha ?? 18 * 60, ...fins);
    const agora = agoraMin != null ? agoraMin : dia.passado ? Infinity : -Infinity;
    return montarLinha<Item>({ itens, de, ate, agora, livres: dia.livres, px, minH: 30, livreMinH: 30, almocoH: 22, passadoH: 12 });
  }, [dia, agoraMin, px]);

  useEffect(() => {
    if (!rolarAoAbrir || !rolagem.current || jaRolou.current === dia.data) return;
    jaRolou.current = dia.data;
    const el = rolagem.current;
    if (linha.agoraY != null) el.scrollTop = Math.max(0, linha.agoraY - el.clientHeight * 0.28);
    else el.scrollTop = 0;
  }, [linha.agoraY, dia.data, rolarAoAbrir]);

  const proximaId = leitura?.proxima?.id;
  const esquecidos = new Set(leitura?.esquecidos.map(e => e.id) ?? []);

  return (
    <div className="tl-rolagem" ref={rolagem} tabIndex={0} aria-label={rotulo}>
      <div className="tl" style={{ height: linha.altura + 24 }}>
        {linha.horas.map(h => (
          <div key={h.min} className="hora" style={{ top: h.y }}><span>{hh(h.min)}</span></div>
        ))}
        <div className="pista">
          {linha.segmentos.map(s => {
            if (s.tipo === 'vazio') {
              if (!s.livre) return null;
              const [li, lf] = s.livre;
              const d = lf - li;
              return (
                <button key={`l${s.inicio}`} className={`livre${s.h < 40 ? ' baixo' : ''}`} style={{ top: s.y, height: s.h }} onClick={() => onLivre([li, lf])}
                  aria-label={`Livre das ${hh(li)} às ${hh(lf)}, ${duracaoTexto(d)}. Marcar`}>
                  <span className="livre-texto"><span className="livre-rotulo">Livre, {duracaoTexto(d)}</span><span className="livre-hora">{hh(li)} às {hh(lf)}</span></span>
                  <span className="livre-mais"><Icone nome="mais" />Marcar</span>
                </button>
              );
            }
            return (
              <div key={`g${s.inicio}`} className="seg" style={{ top: s.y, height: s.h }}>
                {s.itens.map(p => {
                  const estilo: React.CSSProperties = { top: p.top, height: p.altura };
                  if (p.cols > 1) { estilo.left = `calc(${p.col} * (100% / ${p.cols}))`; estilo.width = `calc(100% / ${p.cols} - 4px)`; }
                  const it = p.item;
                  if (it.tipo === 'almoco') return <div key="almoco" className="ev almoco" style={estilo}><span>Almoço</span></div>;
                  if (it.tipo === 'compromisso') {
                    const c = it.c;
                    return (
                      <button key={c.id} className={`ev google${p.altura < 44 ? ' compacto' : ''}`} style={estilo} onClick={() => onCompromisso(c)}
                        aria-label={`Compromisso do Google: ${c.titulo}, ${hh(c.inicio)} às ${hh(c.fim)}`}>
                        <span className="ev-nome">{c.titulo}</span>
                        <span className="ev-sub">Google, {hh(c.inicio)} às {hh(c.fim)}</span>
                      </button>
                    );
                  }
                  const a = it.a;
                  const compacto = p.altura < 44 || p.cols > 1;
                  const atraso = leitura?.atrasoPorId.get(a.id);
                  const st = a.status === 'finalizado' ? 'feito' : a.status === 'faltou' ? 'faltou' : a.status === 'em_atendimento' ? 'atual' : 'marcado';
                  const ehProxima = a.id === proximaId && a.status === 'marcado';
                  const esquecido = esquecidos.has(a.id);
                  let lado: React.ReactNode = null;
                  if (a.status === 'finalizado') lado = <span className="ev-lado">{a.pago ? reais(a.valor ?? a.preco) : 'a receber'}</span>;
                  else if (a.status === 'faltou') lado = <span className="ev-lado">faltou</span>;
                  else if (esquecido) lado = <span className="ev-selo">sem finalizar</span>;
                  else if (atraso) lado = <span className="ev-selo">+{atraso} min</span>;
                  else if (ehProxima) lado = <span className="ev-prox">próxima</span>;
                  const horario = compacto ? hh(a.inicio) : `${hh(a.inicio)} às ${hh(a.fim)}`;
                  const sub = a.status === 'em_atendimento' ? `${a.rotulo}, agora` : `${a.rotulo}, ${horario}`;
                  const estado = a.status === 'finalizado' ? ', finalizado' : a.status === 'em_atendimento' ? ', em atendimento' : a.status === 'faltou' ? ', faltou' : '';
                  return (
                    <button key={a.id} className={`ev atend st-${st}${ehProxima ? ' proxima' : ''}${compacto ? ' compacto' : ''}`} style={estilo}
                      onClick={() => onAtendimento(a)} aria-label={`${a.cliente}, ${a.rotulo}, ${hh(a.inicio)} às ${hh(a.fim)}${estado}`}>
                      {a.status === 'finalizado' && <span className="ev-check"><Icone nome="check" /></span>}
                      <span className="ev-texto">
                        <span className="ev-nome">{p.cols > 1 ? nomeCurto(a.cliente) : a.cliente}</span>
                        <span className="ev-sub">{sub}</span>
                      </span>
                      {a.google === 'erro' && <span className="ev-alerta" title="Não foi para o Google Agenda"><Icone nome="alerta" /></span>}
                      {lado}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
        {linha.agoraY != null && agoraMin != null && (
          <div className="tl-agora" style={{ top: linha.agoraY }} aria-hidden="true"><span>{hh(agoraMin)}</span></div>
        )}
      </div>
    </div>
  );
}
