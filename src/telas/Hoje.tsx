'use client';
/**
 * Hoje: a linha do tempo é a tela; o "agora" fica na doca, no alcance do polegar.
 * Passar o dedo para o lado mostra os dias vizinhos. No computador, o painel do lado se esconde na seta
 * e volta nos três pontinhos.
 */
import { useMemo, useState } from 'react';
import { useDeslizar } from '@/cliente/gestos';
import { usePreferencia } from '@/cliente/preferencias';
import { useAcoes } from '@/cliente/acoes';
import { pedir, useDados } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import { rascunhoVazio } from '@/cliente/rascunho';
import { pxPorMinuto, useLargura } from '@/cliente/telas';
import { reais } from '@/lib/dinheiro';
import { lerDia, textoAtraso, textoResumo } from '@/lib/dia';
import { totalLivre } from '@/lib/horarios';
import { duracaoTexto, hh, minutosTexto, nomeDoDia, paraLocal, rotuloDia, somarDias } from '@/lib/tempo';
import { plural, primeiroNome } from '@/lib/texto';
import type { AtendimentoDTO, DiaDTO } from '@/lib/tipos';
import { Icone } from '@/componentes/Icone';
import { LinhaDoTempo } from '@/componentes/LinhaDoTempo';
import type { PendentesDTO } from '@/folhas/Pendentes';
import { AvisoSemInternet, Carregando, ErroTela } from '@/componentes/Estados';
import { AgendaDia } from './Agenda';

const PAINEL = ['aberto', 'fechado'] as const;

export function TelaHoje() {
  const { estado } = useApp();
  const agora = useAgora();
  const hoje = paraLocal(agora).data;
  const [desloc, setDesloc] = useState(0);
  const [direcao, setDirecao] = useState<'' | 'esq' | 'dir'>('');
  const ir = (n: number) => { setDirecao(n > 0 ? 'esq' : 'dir'); setDesloc(d => d + n); };
  const area = useDeslizar<HTMLDivElement>(() => ir(-1), () => ir(1));
  const data = somarDias(hoje, desloc);
  return (
    <div className="hoje-area" ref={area}>
      {desloc === 0 ? <DiaDeHoje key="hoje" onIr={ir} direcao={direcao} /> : (
        <div key={data} className={`hoje-outro${direcao ? ` entra-${direcao}` : ''}`}>
          <div className="cabeca-dia">
            <div className="cabeca-linha">
              <NavDias onIr={ir} />
              <h1 className="data">{rotuloDia(data, hoje) === 'Amanhã' || rotuloDia(data, hoje) === 'Ontem' ? `${rotuloDia(data, hoje)}, ${nomeDoDia(data).split(', ')[1]}` : nomeDoDia(data)}</h1>
              <button className="btn-texto" onClick={() => { setDirecao(desloc > 0 ? 'dir' : 'esq'); setDesloc(0); }}>Hoje</button>
            </div>
          </div>
          {estado && <AgendaDia data={data} hoje={hoje} agoraMs={agora} />}
        </div>
      )}
    </div>
  );
}

function NavDias({ onIr }: { onIr: (n: number) => void }) {
  return (
    <span className="nav-dias">
      <button className="icon-btn" onClick={() => onIr(-1)} aria-label="Dia anterior"><Icone nome="voltar" /></button>
      <button className="icon-btn" onClick={() => onIr(1)} aria-label="Próximo dia"><Icone nome="avancar" /></button>
    </span>
  );
}

function DiaDeHoje({ onIr, direcao }: { onIr: (n: number) => void; direcao: '' | 'esq' | 'dir' }) {
  const { estado, abrir, setRascunho } = useApp();
  const agora = useAgora();
  const local = paraLocal(agora);
  const [painel, trocarPainel] = usePreferencia('hoje-painel', 'aberto', PAINEL);
  const { dados: dia, erro, doCache, quando, recarregar } = useDados<DiaDTO>(estado ? `/api/dia?data=${local.data}` : null);
  const { dados: pendentes } = useDados<PendentesDTO>(estado ? '/api/pendentes' : null);
  const largura = useLargura();
  const acoes = useAcoes();

  const leitura = useMemo(() => (dia ? lerDia(dia.atendimentos, local.min) : null), [dia, local.min]);
  if (!dia) return erro && !doCache ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando />;

  const livresAgora = dia.livres.map(([s, e]) => [Math.max(s, Math.ceil(local.min / 5) * 5), e] as [number, number]).filter(([s, e]) => e - s >= 5);
  const livreRestante = totalLivre(livresAgora);
  const marcarNoEspaco = ([s, e]: [number, number]) => {
    setRascunho(rascunhoVazio({ espaco: { data: dia.data, inicio: s, fim: e } }));
    abrir({ tipo: 'marcar' });
  };
  const abrirAtendimento = (a: AtendimentoDTO) => {
    if (a.status === 'em_atendimento') abrir({ tipo: 'finalizar', id: a.id });
    else abrir({ tipo: 'detalhe', id: a.id });
  };

  return (
    <div className={`hoje${painel === 'fechado' ? ' sem-painel' : ''}${direcao ? ` entra-${direcao}` : ''}`}>
      <div className="cabeca-dia">
        <div className="cabeca-linha">
          <NavDias onIr={onIr} />
          <h1 className="data">{dia.nome}</h1>
          {painel === 'fechado' && (
            <button className="icon-btn so-largo mostrar-painel" onClick={() => trocarPainel('aberto')} aria-label="Mostrar o painel do lado" title="Mostrar o painel">
              <Icone nome="pontos" />
            </button>
          )}
        </div>
        {dia.especial && <p className="especial">{dia.especial}{dia.expediente ? `, ${hh(dia.expediente.abre)} às ${hh(dia.expediente.fecha)}` : ''}</p>}
        {dia.diaInteiro.length > 0 && <p className="dia-inteiro">Dia todo no Google: {dia.diaInteiro.map(d => d.titulo).join(', ')}</p>}
        {leitura && <p className="resumo">{textoResumo(leitura, livreRestante)}</p>}
        {leitura && leitura.esquecidos.length > 0 && (
          <button className="esquecidos" onClick={() => abrir({ tipo: 'detalhe', id: leitura.esquecidos[0].id })}>
            {leitura.esquecidos.length === 1
              ? `${primeiroNome(leitura.esquecidos[0].cliente)}, ${hh(leitura.esquecidos[0].inicio)}, ficou sem finalizar`
              : `${leitura.esquecidos.length} ${plural(leitura.esquecidos.length, 'atendimento ficou', 'atendimentos ficaram')} sem finalizar`}
          </button>
        )}
        {pendentes && (pendentes.semFinalizar.length > 0 || pendentes.aReceber.length > 0) && (
          <button className="pendentes-btn" onClick={() => abrir({ tipo: 'pendentes' })}>{textoPendentes(pendentes)}</button>
        )}
        <AvisosGoogle />
        {doCache && <AvisoSemInternet quando={quando} />}
      </div>
      {!dia.expediente && dia.atendimentos.length === 0 && dia.compromissos.length === 0 ? (
        <div className="vazio-dia"><p>Hoje é folga.</p></div>
      ) : (
        <LinhaDoTempo
          dia={dia}
          agoraMin={local.min}
          px={pxPorMinuto(largura)}
          leitura={leitura}
          rotulo="Linha do tempo de hoje"
          onAtendimento={abrirAtendimento}
          onCompromisso={c => abrir({ tipo: 'compromisso', compromisso: c, data: dia.data })}
          onLivre={marcarNoEspaco}
        />
      )}
      {leitura && (
        <Doca onEsconder={() => trocarPainel('fechado')} leitura={leitura} agoraMin={local.min} livres={livresAgora} livreRestante={livreRestante}
          onFinalizar={id => abrir({ tipo: 'finalizar', id })} onIniciar={a => void acoes.iniciar(a)} onAbrir={abrirAtendimento} onLivre={marcarNoEspaco} />
      )}
    </div>
  );
}

/** O que mudou sozinho por causa do Google Agenda (horário mudado ou apagado lá). */
function AvisosGoogle() {
  const { estado, mudar, recarregarEstado } = useApp();
  const avisos = estado?.avisos ?? [];
  if (!avisos.length) return null;
  const entendi = async () => {
    const r = await mudar(() => pedir('/api/avisos', { metodo: 'POST', corpo: { ids: avisos.map(a => a.id) } }));
    if (r) await recarregarEstado();
  };
  return (
    <div className="avisos-google" role="status">
      {avisos.map(a => <p key={a.id}>{a.texto}</p>)}
      <button className="link-btn" onClick={() => void entendi()}>Entendi</button>
    </div>
  );
}

function textoPendentes(p: PendentesDTO): string {
  const partes: string[] = [];
  if (p.semFinalizar.length) partes.push(`${p.semFinalizar.length} sem finalizar`);
  if (p.aReceber.length) partes.push(`${reais(p.aReceber.reduce((t, a) => t + (a.valor ?? a.preco), 0))} a receber`);
  return `Pendentes: ${partes.join(', ')}`;
}

function Doca({ onEsconder, leitura, agoraMin, livres, livreRestante, onFinalizar, onIniciar, onAbrir, onLivre }: {
  onEsconder: () => void;
  leitura: ReturnType<typeof lerDia<AtendimentoDTO>>;
  agoraMin: number;
  livres: [number, number][];
  livreRestante: number;
  onFinalizar: (id: string) => void;
  onIniciar: (a: AtendimentoDTO) => void;
  onAbrir: (a: AtendimentoDTO) => void;
  onLivre: (espaco: [number, number]) => void;
}) {
  const { atual, proxima } = leitura;
  return (
    <section className="doca" aria-label="Agora">
      <button className="icon-btn so-largo esconder-painel" onClick={onEsconder} aria-label="Esconder este painel" title="Esconder o painel">
        <Icone nome="avancar" />
      </button>
      {atual ? (
        <AgoraEmAtendimento a={atual} agoraMin={agoraMin} onFinalizar={() => onFinalizar(atual.id)} onAbrir={() => onAbrir(atual)} />
      ) : proxima ? (
        <div className="doca-agora">
          <div className="doca-linha">
            <button className="doca-quem" onClick={() => onAbrir(proxima)}>
              <span className="doca-chamada">{agoraMin > proxima.inicio ? `Era às ${hh(proxima.inicio)}` : `Próxima, às ${hh(proxima.inicio)}`}</span>
              <span className="doca-nome">{proxima.cliente}</span>
              <span className="doca-proc">{proxima.rotulo}, {minutosTexto(proxima.fim - proxima.inicio)}</span>
            </button>
            <button className="btn-primario" onClick={() => onIniciar(proxima)}>Iniciar</button>
          </div>
        </div>
      ) : (
        <div className="doca-agora vazia"><p className="doca-nome">Sem mais atendimentos hoje.</p></div>
      )}
      {atual && proxima && (
        <div className="doca-depois">
          <button className="doca-quem" onClick={() => onAbrir(proxima)}>
            <span className="doca-chamada">Depois, {hh(proxima.inicio)}</span>
            <span className="doca-depois-nome">{proxima.cliente}</span>
            <span className="doca-proc">{proxima.rotulo}</span>
          </button>
          <button className="btn-secundario" onClick={() => onIniciar(proxima)}>Iniciar</button>
        </div>
      )}
      {leitura.atraso && <p className="atraso">{textoAtraso(leitura.atraso)}</p>}
      {livres.length > 0 && (
        <div className="doca-livres">
          <h2 className="doca-titulo">Livre hoje</h2>
          <ul>
            {livres.map(([s, e]) => (
              <li key={s}>
                <button className="doca-livre" onClick={() => onLivre([s, e])} aria-label={`Marcar das ${hh(s)} às ${hh(e)}`}>
                  <span>{hh(s)} às {hh(e)}</span>
                  <span className="doca-livre-min">{duracaoTexto(e - s)}</span>
                  <Icone nome="mais" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="resumo-lateral">{textoResumo(leitura, livreRestante, true)}</p>
    </section>
  );
}

function AgoraEmAtendimento({ a, agoraMin, onFinalizar, onAbrir }: { a: AtendimentoDTO; agoraMin: number; onFinalizar: () => void; onAbrir: () => void }) {
  const previsto = a.fim - a.inicio;
  const inicio = a.realInicio ?? a.inicio;
  const passou = Math.max(0, Math.floor(agoraMin - inicio));
  const pct = Math.min(100, Math.round((passou / previsto) * 100));
  const alem = passou - previsto;
  return (
    <div className="doca-agora">
      <div className="doca-linha">
        <button className="doca-quem" onClick={onAbrir}>
          <span className="doca-chamada"><span className="led" aria-hidden="true" />Em atendimento desde {hh(inicio)}</span>
          <span className="doca-nome">{a.cliente}</span>
          <span className="doca-proc">{a.rotulo}</span>
        </button>
        <button className="btn-primario finalizar" onClick={onFinalizar}>Finalizar</button>
      </div>
      <div className="medidor" style={{ '--marca': `calc(100% * 5 / ${previsto})` } as React.CSSProperties} role="img" aria-label={`${passou} de ${previsto} minutos`}>
        <span className="medidor-cheio" style={{ width: `${pct}%` }} />
      </div>
      <p className="medidor-rotulo">
        <span>{passou} de {previsto} min</span>
        <span>{alem > 0 ? `passou ${alem} min` : `previsto até ${hh(inicio + previsto)}`}</span>
      </p>
    </div>
  );
}
