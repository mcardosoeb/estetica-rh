'use client';
/**
 * Marcar: Cliente → Procedimento → Horário → Confirmar.
 * Também começa por um espaço livre (dia e hora já escolhidos), por um compromisso do Google
 * (transformar) ou por "Só procurar horário" (só a duração). Remarcar usa Horário → Confirmar.
 * O rascunho fica no aparelho: se ela sair no meio, continua de onde parou.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { RespostaAtendimento } from '@/cliente/acoes';
import { pedir, useDados } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import { rascunhoVazio, type ProcEscolhido, type Rascunho } from '@/cliente/rascunho';
import { copiarTexto } from '@/cliente/telas';
import { reais } from '@/lib/dinheiro';
import { duracoesRapidas } from '@/lib/duracao';
import { conflitos as acharConflitos, minutoMinimoHoje, sugerirTres, textoCopiar, textoCopiarDias, todosInicios, type Intervalo } from '@/lib/horarios';
import { fraseDia, hh, minutosTexto, paraLocal, somarDias } from '@/lib/tempo';
import { capitalizarNome, maiuscula, primeiroNome, rotuloProcedimentos } from '@/lib/texto';
import type { ClienteResumoDTO, DiaLivreDTO, ProcedimentoDTO, SugestaoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Icone } from '@/componentes/Icone';
import { novoIdLocal } from '@/cliente/rascunho';

type Set = (p: Partial<Rascunho>) => void;

const PASSOS_NOVO = ['Cliente', 'Procedimento', 'Horário', 'Confirmar'];
const PASSOS_ESPACO = ['Cliente', 'Procedimento', 'Confirmar'];
const PASSOS_REMARCAR = ['Horário', 'Confirmar'];
const NOME_PASSO: Record<Rascunho['passo'], string> = { cliente: 'Cliente', procedimento: 'Procedimento', horario: 'Horário', confirmar: 'Confirmar' };

export function FluxoMarcar() {
  const { rascunho: r, setRascunho, fechar } = useApp();
  if (!r) return null;
  const set: Set = p => setRascunho(x => (x ? { ...x, ...p } : x));
  const passos = r.editId ? PASSOS_REMARCAR : r.espaco ? PASSOS_ESPACO : PASSOS_NOVO;
  const indice = Math.max(0, passos.indexOf(NOME_PASSO[r.passo]));
  const titulo = r.editId ? `Remarcar ${primeiroNome(r.clienteNome ?? '')}` : r.googleId ? 'Transformar em atendimento' : 'Marcar';

  const voltar = (() => {
    if (r.passo === 'cliente') return null;
    if (r.passo === 'procedimento') return () => set({ passo: 'cliente' });
    if (r.passo === 'horario') return r.editId ? null : () => set({ passo: 'procedimento' });
    return () => set({ passo: r.espaco && !r.editId ? 'procedimento' : 'horario' });
  })();
  const recomecar = !r.editId && !r.googleId && (r.clienteId || r.procs.length || r.soDuracao)
    ? <button className="link-recomecar" onClick={() => setRascunho(rascunhoVazio())}>Começar de novo</button>
    : null;
  const comum = { r, set, titulo, passos, indice, voltar, fechar, recomecar };

  switch (r.passo) {
    case 'cliente': return <PassoCliente {...comum} />;
    case 'procedimento': return <PassoProcedimento {...comum} />;
    case 'horario': return <PassoHorario {...comum} />;
    case 'confirmar': return <PassoConfirmar {...comum} />;
  }
}

interface PassoProps {
  r: Rascunho;
  set: Set;
  titulo: string;
  passos: string[];
  indice: number;
  voltar: (() => void) | null;
  fechar: () => void;
  recomecar: React.ReactNode;
}

function Contexto({ r }: { r: Rascunho }) {
  const hoje = paraLocal(useAgora()).data;
  if (r.googleId && r.espaco) return <p className="folha-contexto">{r.googleTitulo}, {hh(r.espaco.inicio)} às {hh(r.espaco.fim)}</p>;
  if (r.espaco) return <p className="folha-contexto">Livre {r.espaco.data === hoje ? '' : `${fraseDia(r.espaco.data, hoje)}, `}das {hh(r.espaco.inicio)} às {hh(r.espaco.fim)}</p>;
  return null;
}

/* ------------------------------------------------------------------ 1. cliente */

function PassoCliente({ r, set, titulo, passos, indice, voltar, fechar, recomecar }: PassoProps) {
  const { mudar } = useApp();
  const [q, setQ] = useState('');
  const [busca, setBusca] = useState('');
  // cliente nova com nome e telefone, sem sair do Marcar
  const [criando, setCriando] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const [novoTel, setNovoTel] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setBusca(q.trim()), 150);
    return () => window.clearTimeout(t);
  }, [q]);
  const { dados: recentes } = useDados<{ clientes: ClienteResumoDTO[] }>(busca ? null : '/api/clientes?recentes=1');
  const { dados: achadas } = useDados<{ clientes: ClienteResumoDTO[] }>(busca ? `/api/clientes?q=${encodeURIComponent(busca)}` : null);
  const lista = busca ? achadas?.clientes : recentes?.clientes;

  const escolher = (c: { id: string; nome: string; habitual: ClienteResumoDTO['habitual'] }) => {
    const temProc = r.procs.length > 0 || r.soDuracao;
    set({ clienteId: c.id, clienteNome: c.nome, habitual: c.habitual, passo: temProc && (r.inicio != null || r.espaco) ? 'confirmar' : 'procedimento' });
  };
  const nova = async (texto: string, telefone?: string) => {
    const nome = capitalizarNome(texto);
    if (!nome) return;
    const id = novoIdLocal();
    const tel = telefone?.trim();
    const resp = await mudar(() => pedir<{ id: string; nome: string }>('/api/clientes', { metodo: 'POST', corpo: tel ? { id, nome, telefone: tel } : { id, nome } }));
    if (resp) escolher({ id: resp.id, nome, habitual: null });
  };
  const abrirCadastro = () => { setNovoNome(capitalizarNome(q)); setNovoTel(''); setCriando(true); };

  if (criando) {
    return (
      <Folha titulo={titulo} onFechar={fechar} onVoltar={() => setCriando(false)} passos={passos} passo={indice} classe="folha-marcar folha-form"
        rodape={<button className="btn-primario largo" disabled={!novoNome.trim()} onClick={() => void nova(novoNome, novoTel)}>Salvar e continuar</button>}>
        <Contexto r={r} />
        <h2 className="folha-subtitulo">Cliente nova</h2>
        <label className="campo">
          <span>Nome</span>
          <input value={novoNome} maxLength={80} onChange={e => setNovoNome(e.target.value)} autoComplete="off" autoCapitalize="words" autoFocus />
        </label>
        <label className="campo">
          <span>Telefone (opcional)</span>
          <input value={novoTel} maxLength={30} inputMode="tel" type="tel" onChange={e => setNovoTel(e.target.value)} placeholder="(44) 90000-0000" autoComplete="off" />
          <span className="campo-dica">Com o telefone, o card do agendamento abre a conversa no WhatsApp.</span>
        </label>
      </Folha>
    );
  }

  const rodape = !r.espaco && !r.googleId && !r.editId
    ? <button className="btn-secundario largo" onClick={() => set({ clienteId: null, clienteNome: null, habitual: null, passo: 'procedimento' })}>Só procurar horário</button>
    : null;

  return (
    <Folha titulo={titulo} onFechar={fechar} onVoltar={voltar} passos={passos} passo={indice} classe="folha-marcar" rodape={rodape} extraTopo={recomecar}>
      <Contexto r={r} />
      <label className="busca">
        <span className="busca-ico"><Icone nome="busca" /></span>
        <input type="search" placeholder="Buscar cliente" aria-label="Buscar cliente" value={q} onChange={e => setQ(e.target.value)} autoComplete="off" enterKeyHint="search" />
      </label>
      <button className="btn-secundario largo nova-cliente" onClick={abrirCadastro}><Icone nome="mais" /><span>Cliente nova</span></button>
      {!busca && <p className="rotulo-lista">Recentes</p>}
      <div className="lista-escolha">
        {lista?.map(c => (
          <button key={c.id} className="escolha" onClick={() => escolher(c)}>
            <span className="escolha-texto">
              <span className="escolha-titulo">{c.nome}</span>
              {c.habitual && <span className="escolha-sub">{c.habitual.rotulo}, {minutosTexto(c.habitual.minutos)}</span>}
            </span>
          </button>
        ))}
        {busca && lista && lista.length === 0 && <p className="folha-nota">Nenhuma cliente com esse nome.</p>}
        {busca && (
          <button className="escolha nova" onClick={() => void nova(q)}>
            <span className="escolha-texto">
              <span className="escolha-titulo">Nova cliente: {capitalizarNome(q)}</span>
              <span className="escolha-sub">Só o nome. Telefone depois, se quiser.</span>
            </span>
          </button>
        )}
      </div>
    </Folha>
  );
}

/* ------------------------------------------------------------------ 2. procedimento */

function PassoProcedimento({ r, set, titulo, passos, indice, voltar, fechar, recomecar }: PassoProps) {
  const { dados } = useDados<{ procedimentos: ProcedimentoDTO[] }>('/api/procedimentos');
  // null = ainda não mexeu: vale o de sempre da cliente (já marcado), se houver
  const [escolhidos, setSel] = useState<ProcEscolhido[] | null>(r.procs.length ? r.procs : null);
  const procs = dados?.procedimentos ?? [];
  const porId = new Map(procs.map(p => [p.id, p]));
  const habitual = r.habitual && r.habitual.procedimentos.every(p => porId.has(p.id)) ? r.habitual : null;
  const doHabitual = habitual ? habitual.procedimentos.map(p => { const x = porId.get(p.id)!; return { id: x.id, nome: x.nome, preco: x.preco, tempoMedio: x.tempoMedio }; }) : [];
  const sel = escolhidos ?? doHabitual;

  const seguir = (lista: ProcEscolhido[]) => {
    const jaTemHorario = r.inicio != null || !!r.espaco;
    set({
      procs: lista, soDuracao: false,
      duracao: r.googleId ? r.duracao : null, duracaoAjustada: !!r.googleId,
      data: r.espaco ? r.espaco.data : r.data, inicio: r.espaco ? (r.inicio ?? r.espaco.inicio) : r.inicio,
      passo: jaTemHorario ? 'confirmar' : 'horario',
    });
  };
  const alternar = (p: ProcedimentoDTO) => {
    setSel(sel.some(x => x.id === p.id) ? sel.filter(x => x.id !== p.id) : [...sel, { id: p.id, nome: p.nome, preco: p.preco, tempoMedio: p.tempoMedio }]);
  };
  const ehHabitual = !!habitual && sel.length === habitual.procedimentos.length && habitual.procedimentos.every(p => sel.some(x => x.id === p.id));

  const rodape = sel.length > 0
    ? <button className="btn-primario largo" onClick={() => seguir(sel)}>Seguir com {rotuloProcedimentos(sel.map(p => p.nome))}</button>
    : null;

  return (
    <Folha titulo={titulo} onFechar={fechar} onVoltar={voltar} passos={passos} passo={indice} classe="folha-marcar" rodape={rodape} extraTopo={recomecar}>
      <Contexto r={r} />
      <p className="folha-quem">{r.clienteNome ?? 'Sem cliente por enquanto'}</p>
      {habitual && (
        <button className={`escolha habitual${ehHabitual ? ' marcado' : ''}`} aria-pressed={ehHabitual}
          onClick={() => setSel(ehHabitual ? [] : doHabitual)}>
          <span className="escolha-texto">
            <span className="escolha-titulo">{habitual.rotulo}</span>
            <span className="escolha-sub">{r.retorno ? habitual.motivo : `Como sempre. ${habitual.motivo}`}</span>
          </span>
          <span className="escolha-lado">{minutosTexto(habitual.minutos)}</span>
        </button>
      )}
      {!r.clienteId && !r.googleId && (
        <button className="escolha" onClick={() => set({ soDuracao: true, procs: [], duracao: r.duracao ?? 30, duracaoAjustada: true, passo: r.espaco ? 'confirmar' : 'horario' })}>
          <span className="escolha-texto">
            <span className="escolha-titulo">Só a duração</span>
            <span className="escolha-sub">Procurar espaço sem escolher o procedimento agora</span>
          </span>
        </button>
      )}
      {dados && procs.length === 0 && (
        <div className="folha-vazia">
          <p className="folha-nota">Ainda não há procedimentos. Cadastre nome, preço e tempo médio para marcar por aqui.</p>
          <Link className="btn-secundario" href="/ajustes/procedimentos" onClick={fechar}>Cadastrar procedimentos</Link>
        </div>
      )}
      <ul className="lista-procs">
        {procs.map(p => {
          const marcado = sel.some(x => x.id === p.id);
          return (
            <li key={p.id} className={`proc${marcado ? ' marcado' : ''}`}>
              {/* tocar só marca ou desmarca (pode somar vários); seguir é no botão de baixo (pedido do dono, 20/12) */}
              <button className="proc-principal" onClick={() => alternar(p)} aria-pressed={marcado}>
                <span className="escolha-texto">
                  <span className="escolha-titulo">{p.nome}</span>
                  <span className="escolha-sub">{minutosTexto(p.tempoMedio)}, {reais(p.preco)}</span>
                </span>
                <span className="proc-somar" aria-hidden="true"><Icone nome={marcado ? 'check' : 'mais'} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </Folha>
  );
}

/* ------------------------------------------------------------------ duração sugerida */

function useSugestao(r: Rascunho) {
  const url = r.procs.length && !r.soDuracao ? `/api/sugestao?cliente=${r.clienteId ?? ''}&procs=${r.procs.map(p => p.id).join(',')}` : null;
  return useDados<SugestaoDTO>(url).dados;
}

function duracaoAtual(r: Rascunho, s: SugestaoDTO | null): number | null {
  if (r.duracao != null) return r.duracao;
  if (s) return s.minutos;
  if (r.espaco) return r.espaco.fim - r.espaco.inicio;
  return null;
}

function BlocoDuracao({ r, set, sug }: { r: Rascunho; set: Set; sug: SugestaoDTO | null }) {
  const d = duracaoAtual(r, sug);
  if (d == null) return <div className="bloco-duracao"><p className="folha-nota">Calculando a duração…</p></div>;
  const rapidas = r.soDuracao || !sug ? [15, 30, 45, 60, 90] : duracoesRapidas(sug.minutos, sug.tempoMedio);
  const motivo = r.soDuracao ? 'Só a duração' : sug && d === sug.minutos ? sug.motivo : 'Ajustado agora';
  const mudar = (m: number) => set({ duracao: Math.min(600, Math.max(5, m)), duracaoAjustada: true });
  return (
    <div className="bloco-duracao">
      <div className="duracao-topo">
        <output className="duracao-valor">{minutosTexto(d)}</output>
        <span className="duracao-motivo">{motivo}</span>
      </div>
      <div className="duracao-rapidas" role="group" aria-label="Duração">
        {rapidas.map(m => <button key={m} className={`chip${m === d ? ' ligado' : ''}`} aria-pressed={m === d} onClick={() => mudar(m)}>{m} min</button>)}
        <button className="chip" onClick={() => mudar(d - 5)} aria-label="Menos 5 minutos">−5</button>
        <button className="chip" onClick={() => mudar(d + 5)} aria-label="Mais 5 minutos">+5</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 3. horário */

function livresAPartirDeAgora(dia: DiaLivreDTO, hoje: string, agoraMin: number): Intervalo[] {
  if (dia.data !== hoje) return dia.livres;
  const de = minutoMinimoHoje(agoraMin);
  return dia.livres.map(([s, e]) => [Math.max(s, de), e] as Intervalo).filter(([s, e]) => e - s >= 5);
}

function PassoHorario({ r, set, titulo, passos, indice, voltar, fechar, recomecar }: PassoProps) {
  const agora = useAgora(30000);
  const local = paraLocal(agora);
  const sug = useSugestao(r);
  const ignorar = r.editId ? `&ignorar=${r.editId}` : '';
  const { dados: proximosDados } = useDados<{ dias: DiaLivreDTO[] }>(`/api/horarios?dias=8${ignorar}`);
  const [outroAberto, setOutroAberto] = useState(false);
  const diasLista = proximosDados?.dias ?? [];
  const foraDaLista = r.data && !diasLista.some(d => d.data === r.data) ? r.data : null;
  const { dados: outro } = useDados<{ dias: DiaLivreDTO[] }>(foraDaLista ? `/api/horarios?data=${foraDaLista}${ignorar}` : null);
  const [mostrarTodos, setMostrarTodos] = useState(false);
  const [copiadoTexto, setCopiadoTexto] = useState<string | null>(null);
  const d = duracaoAtual(r, sug);

  const sugestoesDe = (dia: DiaLivreDTO) => (d && !dia.folga ? sugerirTres(livresAPartirDeAgora(dia, local.data, local.min), d, dia.menor) : []);
  // sem dia escolhido: um horário em cada um dos próximos dias com espaço (bom para "tem horário essa semana?")
  const proximos = !r.data;
  const primeiras: { dia: DiaLivreDTO; inicio: number }[] = [];
  if (proximos) {
    for (const x of diasLista) {
      const t = sugestoesDe(x)[0];
      if (t != null) primeiras.push({ dia: x, inicio: t });
      if (primeiras.length === 3) break;
    }
  }
  const diaSel: DiaLivreDTO | null = proximos ? null : foraDaLista ? (outro?.dias[0] ?? null) : (diasLista.find(x => x.data === r.data) ?? null);

  const tres = diaSel ? sugestoesDe(diaSel) : [];
  const livres = diaSel ? livresAPartirDeAgora(diaSel, local.data, local.min) : [];
  const faixas = d ? todosInicios(livres, d) : [];
  const extras = faixas.reduce((n, f) => n + f.inicios.length, 0) - tres.length;
  const texto = proximos ? textoCopiarDias(primeiras.map(p => ({ frase: p.dia.frase, inicio: p.inicio }))) : diaSel ? textoCopiar(diaSel.frase, tres) : '';
  const copiado = !!texto && copiadoTexto === texto;
  const quem = [r.clienteNome, r.soDuracao ? 'só a duração' : rotuloProcedimentos(r.procs.map(p => p.nome))].filter(Boolean).join(', ');
  const escolherHorario = (data: string, t: number) => { if (d) set({ data, inicio: t, duracao: d, passo: 'confirmar' }); };
  const escolherDia = (data: string | null) => { set({ data }); setMostrarTodos(false); };

  return (
    <Folha titulo={titulo} onFechar={fechar} onVoltar={voltar} passos={passos} passo={indice} classe="folha-marcar" extraTopo={recomecar}>
      <p className="folha-quem">{maiuscula(quem)}</p>
      <BlocoDuracao r={r} set={set} sug={sug} />
      <div className="chips-dias" role="group" aria-label="Dia">
        <button className={`chip${proximos ? ' ligado' : ''}`} aria-pressed={proximos} onClick={() => escolherDia(null)}>Próximos</button>
        {diasLista.map(x => (
          <button key={x.data} className={`chip${diaSel?.data === x.data ? ' ligado' : ''}`} aria-pressed={diaSel?.data === x.data} onClick={() => escolherDia(x.data)}>{x.rotulo}</button>
        ))}
        <button className={`chip${foraDaLista ? ' ligado' : ''}`} aria-expanded={outroAberto} onClick={() => setOutroAberto(v => !v)}>{foraDaLista && outro?.dias[0] ? outro.dias[0].rotulo : 'Outro dia'}</button>
      </div>
      {outroAberto && (
        <label className="campo campo-data">
          <span>Escolha o dia</span>
          <input type="date" min={local.data} max={somarDias(local.data, 365)} value={foraDaLista ?? ''} onChange={e => { if (e.target.value) escolherDia(e.target.value); }} />
        </label>
      )}
      {proximos ? (
        !proximosDados ? (
          <p className="folha-nota">Carregando os horários…</p>
        ) : (
          <div className="horarios">
            {primeiras.length ? primeiras.map(p => (
              <button key={p.dia.data} className="horario" onClick={() => escolherHorario(p.dia.data, p.inicio)}>
                <span className="horario-dia">{p.dia.rotulo}</span>
                {hh(p.inicio)}<span className="horario-fim">até {hh(p.inicio + (d ?? 0))}</span>
              </button>
            )) : <p className="folha-nota">Sem espaço de {minutosTexto(d ?? 0)} nos próximos dias. Escolha outro dia.</p>}
          </div>
        )
      ) : !diaSel ? (
        <p className="folha-nota">Carregando os horários…</p>
      ) : diaSel.folga ? (
        <p className="folha-nota">{maiuscula(diaSel.frase)} é folga. Escolha outro dia.</p>
      ) : (
        <div className="horarios">
          {tres.length ? tres.map(t => (
            <button key={t} className="horario" onClick={() => escolherHorario(diaSel.data, t)}>
              {hh(t)}<span className="horario-fim">até {hh(t + (d ?? 0))}</span>
            </button>
          )) : <p className="folha-nota">Sem espaço de {minutosTexto(d ?? 0)} {diaSel.frase}. Veja outro dia.</p>}
        </div>
      )}
      {texto && (
        <div className="caixa-copiar">
          <p className="copiar-texto">{texto}</p>
          <button className="btn-secundario" onClick={async () => { if (await copiarTexto(texto)) setCopiadoTexto(texto); }}>
            <Icone nome={copiado ? 'check' : 'copiar'} /><span>{copiado ? 'Copiado' : 'Copiar horários'}</span>
          </button>
        </div>
      )}
      {diaSel && extras > 0 && (
        <>
          <button className="mais-horarios" aria-expanded={mostrarTodos} onClick={() => setMostrarTodos(v => !v)}>
            {mostrarTodos ? 'Esconder os outros horários' : `Todos os horários de ${diaSel.frase}`}
          </button>
          {mostrarTodos && faixas.map(f => (
            <div key={f.livre[0]}>
              <p className="faixa-livre">Livre das {hh(f.livre[0])} às {hh(f.livre[1])}</p>
              <div className="horarios-todos">
                {f.inicios.map(t => <button key={t} className="chip" onClick={() => escolherHorario(diaSel.data, t)}>{hh(t)}</button>)}
              </div>
            </div>
          ))}
        </>
      )}
    </Folha>
  );
}

/* ------------------------------------------------------------------ 4. confirmar */

function PassoConfirmar({ r, set, titulo, passos, indice, voltar, fechar, recomecar }: PassoProps) {
  const { mudar, avisar, setRascunho, estado } = useApp();
  const sug = useSugestao(r);
  const ignorar = r.editId ? `&ignorar=${r.editId}` : '';
  const { dados } = useDados<{ dias: DiaLivreDTO[] }>(r.data ? `/api/horarios?data=${r.data}${ignorar}` : null);
  const [forcar, setForcar] = useState(false);
  const [conflitosServidor, setConflitosServidor] = useState<{ quem: string; inicio: number; fim: number }[]>([]);
  const [enviando, setEnviando] = useState(false);
  const dia = dados?.dias[0] ?? null;
  const d = duracaoAtual(r, sug) ?? 30;
  const inicio = r.inicio ?? r.espaco?.inicio ?? null;

  if (inicio == null || !r.data) {
    return (
      <Folha titulo={titulo} onFechar={fechar} onVoltar={voltar} passos={passos} passo={indice} classe="folha-marcar">
        <p className="folha-nota">Escolha um horário.</p>
        <button className="btn-secundario largo" onClick={() => set({ passo: 'horario' })}>Ver horários</button>
      </Folha>
    );
  }
  const fim = inicio + d;
  const ocupados = (dia?.ocupados ?? []).filter(o => !(r.googleId && r.espaco && o.quem === r.googleTitulo && o.inicio === r.espaco.inicio && o.fim === r.espaco.fim));
  const locais = acharConflitos(ocupados, inicio, fim);
  if (dia?.expediente?.almoco && dia.expediente.almoco[0] < fim && dia.expediente.almoco[1] > inicio) locais.push({ quem: 'o almoço', inicio: dia.expediente.almoco[0], fim: dia.expediente.almoco[1] });
  const conflitos = conflitosServidor.length ? conflitosServidor : locais;
  const passaDoHorario = dia?.expediente && (fim > dia.expediente.fecha || inicio < dia.expediente.abre);
  const nome = r.clienteNome ? primeiroNome(r.clienteNome) : null;
  const podeLembrar = !!(r.clienteId && r.procs.length && !r.soDuracao && sug && d !== sug.minutos);
  const faltaCliente = !r.clienteId;
  const faltaProc = r.soDuracao || !r.procs.length;
  const frase = dia ? dia.frase : '';
  const opcoesEspaco = r.espaco && !r.googleId && d < r.espaco.fim - r.espaco.inicio
    ? [...new Set([r.espaco.inicio, Math.floor((r.espaco.fim - d) / 5) * 5])].filter(t => t >= r.espaco!.inicio && t + d <= r.espaco!.fim)
    : [];
  const mudarDuracao = (m: number) => { set({ duracao: Math.min(600, Math.max(5, m)), duracaoAjustada: true }); setConflitosServidor([]); setForcar(false); };

  const confirmar = async () => {
    if (faltaCliente || faltaProc || enviando) return;
    setEnviando(true);
    const marcarDeNovo = forcar || conflitos.length > 0;
    const resp = await mudar(() => (r.editId
      ? pedir<RespostaAtendimento>(`/api/atendimentos/${r.editId}`, { metodo: 'PATCH', corpo: { acao: 'remarcar', data: r.data, inicio, duracao: d, forcar: marcarDeNovo, lembrar: r.lembrar && podeLembrar } })
      : pedir<RespostaAtendimento>('/api/atendimentos', {
        metodo: 'POST',
        corpo: { id: r.idNovo, clienteId: r.clienteId, procedimentos: r.procs.map(p => p.id), data: r.data, inicio, duracao: d, lembrar: r.lembrar && podeLembrar, forcar: marcarDeNovo, googleId: r.googleId },
      })));
    setEnviando(false);
    if (!resp) return;
    if (resp.conflitos.length && (!resp.atendimento || r.editId) && !resp.desfazer) {
      setConflitosServidor(resp.conflitos);
      setForcar(true);
      return;
    }
    const alvo = resp.atendimento;
    setRascunho(null);
    fechar();
    const quando = `${frase} às ${hh(inicio)}`;
    const desfazer = resp.desfazer && alvo
      ? [{ rotulo: 'Desfazer', fazer: () => void mudar(() => pedir(`/api/atendimentos/${alvo.id}`, { metodo: 'PATCH', corpo: { acao: 'desfazer', token: resp.desfazer } })).then(x => { if (x) avisar({ texto: 'Desfeito.' }); }) }]
      : [];
    const google = estado?.google.conectado && !r.googleId ? ' Indo para o Google Agenda.' : '';
    const texto = r.editId ? `${nome} remarcada para ${quando}.${google}` : r.googleId ? `Pronto: virou atendimento de ${nome}.` : `Marcado: ${nome}, ${quando}.${google}`;
    avisar({ texto, acoes: desfazer });
  };

  const rotuloBotao = conflitos.length ? 'Marcar mesmo assim' : r.editId ? 'Remarcar' : r.googleId ? 'Transformar' : 'Marcar';
  return (
    <Folha titulo={titulo} onFechar={fechar} onVoltar={voltar} passos={passos} passo={indice} classe="folha-marcar" extraTopo={recomecar}
      rodape={<button className="btn-primario largo" disabled={faltaCliente || faltaProc || enviando || !dia} onClick={() => void confirmar()}>{rotuloBotao}</button>}>
      <Contexto r={r} />
      <dl className="confirmar">
        <div>
          <dt>Cliente</dt>
          <dd>{r.clienteNome ?? <button className="link-btn" onClick={() => set({ passo: 'cliente' })}>Escolher cliente</button>}</dd>
        </div>
        <div>
          <dt>Procedimento</dt>
          <dd>{faltaProc ? <button className="link-btn" onClick={() => set({ passo: 'procedimento' })}>Escolher procedimento</button> : rotuloProcedimentos(r.procs.map(p => p.nome))}</dd>
        </div>
        {!faltaProc && !r.editId && (
          <div>
            <dt>Valor</dt>
            <dd>{reais(r.procs.reduce((soma, p) => soma + p.preco, 0))}</dd>
          </div>
        )}
        <div>
          <dt>Quando</dt>
          <dd>
            {dia ? `${maiuscula(frase)}, ${hh(inicio)} às ${hh(fim)}` : '…'}
            {opcoesEspaco.length > 1 && (
              <span className="mini-opcoes" role="group" aria-label="Começar às">
                {opcoesEspaco.map(t => <button key={t} className={`chip${t === inicio ? ' ligado' : ''}`} aria-pressed={t === inicio} onClick={() => { set({ inicio: t }); setConflitosServidor([]); setForcar(false); }}>{hh(t)}</button>)}
              </span>
            )}
            {!r.googleId && <button className="link-btn pequeno" onClick={() => set({ passo: 'horario', data: r.data })}>Outro horário</button>}
          </dd>
        </div>
        <div>
          <dt>Duração</dt>
          <dd>
            {minutosTexto(d)}
            <span className="dd-sub">{r.soDuracao ? 'só a duração' : sug && d === sug.minutos ? sug.motivo : 'ajustada'}</span>
            <span className="mini-opcoes">
              <button className="chip" onClick={() => mudarDuracao(d - 5)} aria-label="Menos 5 minutos">−5</button>
              <button className="chip" onClick={() => mudarDuracao(d + 5)} aria-label="Mais 5 minutos">+5</button>
            </span>
          </dd>
        </div>
      </dl>
      {podeLembrar && nome && (
        <label className="lembrar">
          <input type="checkbox" checked={r.lembrar} onChange={e => set({ lembrar: e.target.checked })} />
          <span>Lembrar {minutosTexto(d)} para {nome}</span>
        </label>
      )}
      {conflitos.length > 0 && (
        <p className="conflito" role="alert">
          Bate com {conflitos.map(c => `${c.quem}, ${hh(c.inicio)} às ${hh(c.fim)}`).join('; ')}. Você pode marcar mesmo assim.
        </p>
      )}
      {passaDoHorario && !conflitos.length && <p className="conflito" role="alert">Fica fora do horário de atendimento. Você pode marcar mesmo assim.</p>}
    </Folha>
  );
}
