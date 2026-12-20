'use client';
/**
 * Semana em grade, no jeito do Google Agenda: sete colunas, horas descendo à esquerda, cada coisa no seu
 * horário. Clientes em blocos claros, compromissos do Google (faculdade e o resto) listrados com o título,
 * horários livres em destaque para marcar, e a linha do agora em âmbar.
 */
import { useEffect, useMemo, useRef } from 'react';
import { faixaDeHoras, lado } from '@/lib/grade';
import { diaCurto, diasEntre, duracaoTexto, hh, nomeDoDia, partesData } from '@/lib/tempo';
import { nomeCurto } from '@/lib/texto';
import type { AtendimentoDTO, CompromissoDTO, DiaDTO } from '@/lib/tipos';

type Bloco =
  | { tipo: 'a'; id: string; inicio: number; fim: number; a: AtendimentoDTO }
  | { tipo: 'c'; id: string; inicio: number; fim: number; c: CompromissoDTO };

interface Props {
  dias: DiaDTO[];
  hoje: string;
  agoraMin: number;
  /** Pixels por minuto. */
  px: number;
  onDia: (data: string) => void;
  onAtendimento: (a: AtendimentoDTO) => void;
  onCompromisso: (c: CompromissoDTO, data: string) => void;
  onLivre: (data: string, inicio: number, fim: number) => void;
}

export function GradeSemana({ dias, hoje, agoraMin, px, onDia, onAtendimento, onCompromisso, onLivre }: Props) {
  const rolagem = useRef<HTMLDivElement>(null);
  const colunas = useMemo(() => dias.map(dia => {
    const blocos: Bloco[] = [
      ...dia.atendimentos.filter(a => a.status !== 'cancelado').map(a => ({ tipo: 'a' as const, id: a.id, inicio: a.inicio, fim: Math.max(a.fim, a.inicio + 10), a })),
      ...dia.compromissos.filter(c => !c.livre).map(c => ({ tipo: 'c' as const, id: c.id, inicio: c.inicio, fim: Math.max(c.fim, c.inicio + 10), c })),
    ];
    return { dia, blocos: lado(blocos), dif: diasEntre(hoje, dia.data) };
  }), [dias, hoje]);
  const [de, ate] = useMemo(() => faixaDeHoras(colunas.map(c => ({ expediente: c.dia.expediente, itens: c.blocos.map(b => b.item) }))), [colunas]);
  const altura = (ate - de) * px;
  const y = (min: number) => (Math.min(Math.max(min, de), ate) - de) * px;
  const temDiaInteiro = dias.some(d => d.diaInteiro.length > 0);
  const chave = dias[0]?.data;

  // abre perto do agora (semana atual) ou do começo do expediente
  useEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const temHoje = colunas.some(c => c.dif === 0);
    const abre = Math.min(...colunas.map(c => c.dia.expediente?.abre ?? 9 * 60));
    const alvo = temHoje ? agoraMin - 90 : abre - 30;
    el.scrollTop = Math.max(0, y(alvo));
    // só ao trocar de semana
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const horas: number[] = [];
  for (let m = de; m <= ate; m += 60) horas.push(m);

  return (
    <div className="gs" style={{ '--gs-cols': dias.length } as React.CSSProperties}>
      <div className="gs-cab" role="row">
        <span className="gs-canto" aria-hidden="true" />
        {colunas.map(({ dia, dif }) => (
          <button key={dia.data} className={`gs-dia${dif === 0 ? ' hoje' : ''}${dif < 0 ? ' passado' : ''}`} onClick={() => onDia(dia.data)}
            aria-label={`${nomeDoDia(dia.data)}. Abrir o dia`}>
            <span className="gs-dia-nome">{diaCurto(dia.data)}</span>
            <span className="gs-dia-num">{partesData(dia.data)[2]}</span>
            {dia.especial && <span className="gs-dia-esp">{dia.especial}</span>}
          </button>
        ))}
      </div>
      {temDiaInteiro && (
        <div className="gs-inteiro">
          <span className="gs-canto" aria-hidden="true" />
          {dias.map(d => (
            <div key={d.data} className="gs-inteiro-col">
              {d.diaInteiro.map(x => <span key={x.id} className="gs-inteiro-item" title={x.titulo}>{x.titulo}</span>)}
            </div>
          ))}
        </div>
      )}
      <div className="gs-rolagem" ref={rolagem} tabIndex={0} aria-label="Semana, hora a hora">
        <div className="gs-corpo" style={{ height: altura + 12 }}>
          <div className="gs-horas" aria-hidden="true">
            {horas.map(m => <span key={m} style={{ top: y(m) }}>{hh(m)}</span>)}
          </div>
          <div className="gs-colunas">
            {horas.map(m => <div key={m} className="gs-linha" style={{ top: y(m) }} aria-hidden="true" />)}
            {colunas.map(({ dia, blocos, dif }) => {
              const exp = dia.expediente;
              const livres = dif < 0 ? [] : dia.livres
                .map(([s, e]) => [dif === 0 ? Math.max(s, Math.ceil(agoraMin / 5) * 5) : s, e] as [number, number])
                .filter(([s, e]) => e - s >= Math.max(15, dia.menor || 15));
              return (
                <div key={dia.data} className={`gs-col${dif === 0 ? ' hoje' : ''}${dif < 0 ? ' passado' : ''}${!exp ? ' folga' : ''}`}
                  role="group" aria-label={nomeDoDia(dia.data)}>
                  {exp && <div className="gs-exp" style={{ top: y(exp.abre), height: y(exp.fecha) - y(exp.abre) }} aria-hidden="true" />}
                  {livres.map(([s, e]) => {
                    const h = y(e) - y(s);
                    return (
                      <button key={`l${s}`} className={`gs-livre${h < 30 ? ' baixo' : ''}${h < 20 ? ' fino' : ''}`} style={{ top: y(s), height: h }}
                        onClick={() => onLivre(dia.data, s, e)} aria-label={`Livre ${nomeDoDia(dia.data)}, das ${hh(s)} às ${hh(e)}, ${duracaoTexto(e - s)}. Marcar`}>
                        {h >= 20 && <span className="gs-livre-rot">Livre</span>}
                        {h >= 44 && <span className="gs-livre-hora">{hh(s)}–{hh(e)}</span>}
                      </button>
                    );
                  })}
                  {blocos.map(({ item: b, col, cols }) => {
                    const top = y(b.inicio);
                    const h = Math.max(16, y(b.fim) - top - 1);
                    const curto = h < 30 ? ' curto' : '';
                    const estilo: React.CSSProperties = { top, height: h, left: `calc(${col} * 100% / ${cols})`, width: `calc(100% / ${cols} - 2px)` };
                    if (b.tipo === 'c') {
                      return (
                        <button key={b.id} className={`gs-ev gs-google${curto}`} style={estilo} onClick={() => onCompromisso(b.c, dia.data)}
                          aria-label={`Google: ${b.c.titulo}, ${hh(b.inicio)} às ${hh(b.fim)}`} title={`${b.c.titulo}, ${hh(b.inicio)} às ${hh(b.fim)}`}>
                          <span className="gs-ev-nome">{b.c.titulo}</span>
                          <span className="gs-ev-hora">{hh(b.inicio)}</span>
                        </button>
                      );
                    }
                    const a = b.a;
                    const st = a.status === 'finalizado' ? 'feito' : a.status === 'faltou' ? 'faltou' : a.status === 'em_atendimento' ? 'atual' : 'marcado';
                    return (
                      <button key={b.id} className={`gs-ev gs-atend st-${st}${curto}`} style={estilo} onClick={() => onAtendimento(a)}
                        aria-label={`${a.cliente}, ${a.rotulo}, ${hh(a.inicio)} às ${hh(a.fim)}`} title={`${a.cliente}, ${a.rotulo}, ${hh(a.inicio)} às ${hh(a.fim)}`}>
                        <span className="gs-ev-nome">{nomeCurto(a.cliente)}</span>
                        <span className="gs-ev-hora">{hh(a.inicio)}<span className="gs-ev-proc">, {a.rotulo}</span></span>
                      </button>
                    );
                  })}
                  {dif === 0 && agoraMin >= de && agoraMin <= ate && <div className="gs-agora" style={{ top: y(agoraMin) }} aria-hidden="true" />}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
