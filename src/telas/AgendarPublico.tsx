'use client';
/**
 * Página pública de agendamento: a própria cliente escolhe o procedimento, o dia e o horário
 * e deixa nome e WhatsApp. Entra direto na agenda da Rafaela (e no Google Agenda, se estiver ligado).
 * Não mostra nada de outras clientes: só horários livres.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reais } from '@/lib/dinheiro';
import { diaEMes, duracaoTexto, hh } from '@/lib/tempo';
import { linkWhatsApp, listaE, maiuscula } from '@/lib/texto';

type Mundo = 'real' | 'demo';
interface Proc { id: string; nome: string; preco: number; tempo: number }
interface Pagina { ativo: boolean; nome: string; whatsapp: string | null; endereco: string | null; procedimentos: Proc[] }
interface Dia { data: string; rotulo: string; frase: string; inicios: number[] }
interface Agendado { data: string; frase: string; inicio: number; fim: number; procedimentos: string[]; nome: string }

type Passo = 'procedimento' | 'horario' | 'dados' | 'pronto';

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init });
  const corpo = await r.json().catch(() => null);
  if (!r.ok) {
    const e = new Error(corpo?.erro?.mensagem ?? 'Não deu para carregar. Confira a internet e tente de novo.') as Error & { codigo?: string };
    e.codigo = corpo?.erro?.codigo;
    throw e;
  }
  return corpo as T;
}

/** "Amanhã, 22 de dezembro", "Quinta, dia 25" */
function quando(data: string, frase: string): string {
  return maiuscula(frase.includes('dia') ? frase : `${frase}, ${diaEMes(data)}`);
}

function Logo() {
  return <span role="img" aria-label="Rafaela Holsbach Estética" className="pub-logo" />;
}

function IconeCheck() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="pub-ico"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

export function AgendarPublico({ mundo }: { mundo: Mundo }) {
  const base = `/api/publico/${mundo}`;
  const [pagina, setPagina] = useState<Pagina | null>(null);
  const [erroPagina, setErroPagina] = useState<string | null>(null);
  const [passo, setPasso] = useState<Passo>('procedimento');
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [dias, setDias] = useState<Dia[] | null>(null);
  const [carregandoDias, setCarregandoDias] = useState(false);
  const [dia, setDia] = useState<string | null>(null);
  const [inicio, setInicio] = useState<number | null>(null);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [obs, setObs] = useState('');
  const [site, setSite] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [agendado, setAgendado] = useState<Agendado | null>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    pedir<Pagina>(`${base}/pagina`).then(setPagina).catch(e => setErroPagina(e.message));
  }, [base]);

  // a cada passo, o foco vai para o título (leitor de tela anuncia) e a página volta para o topo
  useEffect(() => {
    window.scrollTo({ top: 0 });
    tituloRef.current?.focus({ preventScroll: true });
  }, [passo]);

  const procs = useMemo(() => (pagina?.procedimentos ?? []).filter(p => escolhidos.includes(p.id)), [pagina, escolhidos]);
  const duracao = procs.reduce((t, p) => t + p.tempo, 0);
  const total = procs.reduce((t, p) => t + p.preco, 0);
  const diaEscolhido = dias?.find(d => d.data === dia) ?? null;

  const carregarDias = useCallback(async (manterDia: string | null = null) => {
    setCarregandoDias(true);
    setErro(null);
    try {
      const r = await pedir<{ dias: Dia[] }>(`${base}/horarios?procs=${escolhidos.join(',')}`);
      setDias(r.dias);
      setDia(manterDia && r.dias.some(d => d.data === manterDia) ? manterDia : r.dias[0]?.data ?? null);
      setInicio(null);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregandoDias(false);
    }
  }, [base, escolhidos]);

  const alternar = (id: string) => setEscolhidos(l => (l.includes(id) ? l.filter(x => x !== id) : l.length >= 4 ? l : [...l, id]));

  const irParaHorario = () => {
    setPasso('horario');
    void carregarDias();
  };

  const confirmar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!diaEscolhido || inicio == null) return;
    setEnviando(true);
    setErro(null);
    try {
      const r = await pedir<Agendado>(`${base}/agendar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ procedimentos: escolhidos, data: diaEscolhido.data, inicio, nome, telefone, observacao: obs || undefined, site: site || undefined }),
      });
      setAgendado(r);
      setPasso('pronto');
    } catch (e) {
      const err = e as Error & { codigo?: string };
      if (err.codigo === 'horario_ocupado') {
        setPasso('horario');
        await carregarDias(diaEscolhido.data);
      }
      setErro(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const recomecar = () => {
    setEscolhidos([]);
    setDias(null);
    setDia(null);
    setInicio(null);
    setObs('');
    setAgendado(null);
    setErro(null);
    setPasso('procedimento');
  };

  const whats = linkWhatsApp(pagina?.whatsapp);
  const voltar = passo === 'horario' ? () => setPasso('procedimento') : passo === 'dados' ? () => setPasso('horario') : null;
  const etapas = ['Procedimento', 'Dia e horário', 'Seus dados'];
  const indice = passo === 'procedimento' ? 0 : passo === 'horario' ? 1 : 2;

  return (
    <div className="pub">
      <header className="pub-topo">
        <Logo />
        {mundo === 'demo' && <p className="pub-demo">Demonstração: os horários são fictícios</p>}
      </header>

      <main className="pub-cartao">
        {!pagina && !erroPagina && <p className="pub-carregando" role="status">Carregando os horários…</p>}
        {erroPagina && <p className="pub-erro" role="alert">{erroPagina}</p>}

        {pagina && (!pagina.ativo || !pagina.procedimentos.length) && (
          <section className="pub-fechado">
            <h1 className="pub-titulo" tabIndex={-1} ref={tituloRef}>Agendamento online fechado</h1>
            <p className="pub-texto">No momento, os horários são marcados direto com a Rafaela.</p>
            {whats && <a className="pub-btn" href={whats} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>}
          </section>
        )}

        {pagina?.ativo && pagina.procedimentos.length > 0 && (
          <>
            {passo !== 'pronto' && (
              <>
                <div className="pub-cab">
                  {voltar ? (
                    <button type="button" className="pub-voltar" onClick={voltar}>
                      <svg viewBox="0 0 24 24" aria-hidden="true" className="pub-ico"><path d="M15 5l-7 7 7 7" /></svg>Voltar
                    </button>
                  ) : <span />}
                </div>
                <ol className="pub-etapas" aria-label="Etapas">
                  {etapas.map((e, i) => (
                    <li key={e} className={i < indice ? 'feito' : i === indice ? 'atual' : ''} aria-current={i === indice ? 'step' : undefined}>{e}</li>
                  ))}
                </ol>
              </>
            )}

            {passo === 'procedimento' && (
              <section>
                <h1 className="pub-titulo" tabIndex={-1} ref={tituloRef}>Agende seu horário</h1>
                <p className="pub-texto">Escolha o que você quer fazer. Pode escolher mais de um.</p>
                <ul className="pub-procs">
                  {pagina.procedimentos.map(p => {
                    const marcado = escolhidos.includes(p.id);
                    return (
                      <li key={p.id}>
                        <label className={`pub-proc${marcado ? ' marcado' : ''}`}>
                          <input type="checkbox" checked={marcado} onChange={() => alternar(p.id)} />
                          <span className="pub-proc-nome">{p.nome}</span>
                          <span className="pub-proc-info">{duracaoTexto(p.tempo)} · {reais(p.preco)}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <div className="pub-barra">
                  <p className="pub-resumo">{procs.length ? `${listaE(procs.map(p => p.nome))}, ${duracaoTexto(duracao)}` : 'Nenhum procedimento escolhido'}</p>
                  <button type="button" className="pub-btn" disabled={!procs.length} onClick={irParaHorario}>Escolher horário</button>
                </div>
              </section>
            )}

            {passo === 'horario' && (
              <section>
                <h1 className="pub-titulo" tabIndex={-1} ref={tituloRef}>Escolha o dia e o horário</h1>
                <p className="pub-texto">{listaE(procs.map(p => p.nome))}, {duracaoTexto(duracao)}.</p>
                {erro && <p className="pub-erro" role="alert">{erro}</p>}
                {carregandoDias && <p className="pub-carregando" role="status">Procurando horários livres…</p>}
                {!carregandoDias && dias && !dias.length && (
                  <div className="pub-vazio">
                    <p>Não há horário livre para isso nos próximos dias.</p>
                    {whats && <a className="pub-btn secundario" href={whats} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>}
                  </div>
                )}
                {!carregandoDias && dias && dias.length > 0 && (
                  <>
                    <div className="pub-dias" role="radiogroup" aria-label="Dia">
                      {dias.map(d => (
                        <button key={d.data} type="button" role="radio" aria-checked={d.data === dia} className={`pub-dia${d.data === dia ? ' ligado' : ''}`}
                          onClick={() => { setDia(d.data); setInicio(null); }}>
                          <span className="pub-dia-rot">{d.rotulo.split(' ')[0]}</span>
                          <span className="pub-dia-num">{d.data.slice(8).replace(/^0/, '')}</span>
                        </button>
                      ))}
                    </div>
                    {diaEscolhido && (
                      <>
                        <h2 className="pub-subtitulo">{quando(diaEscolhido.data, diaEscolhido.frase)}</h2>
                        <div className="pub-horas" role="radiogroup" aria-label="Horário">
                          {diaEscolhido.inicios.map(i => (
                            <button key={i} type="button" role="radio" aria-checked={i === inicio} className={`pub-hora${i === inicio ? ' ligado' : ''}`} onClick={() => setInicio(i)}>
                              {hh(i)}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    <div className="pub-barra">
                      <p className="pub-resumo">{inicio != null && diaEscolhido ? `${maiuscula(diaEscolhido.frase)}, às ${hh(inicio)}` : 'Escolha um horário'}</p>
                      <button type="button" className="pub-btn" disabled={inicio == null} onClick={() => { setErro(null); setPasso('dados'); }}>Continuar</button>
                    </div>
                  </>
                )}
              </section>
            )}

            {passo === 'dados' && diaEscolhido && inicio != null && (
              <form onSubmit={confirmar} noValidate={false}>
                <h1 className="pub-titulo" tabIndex={-1} ref={tituloRef}>Seus dados</h1>
                <div className="pub-escolha">
                  <p className="pub-escolha-hora">{quando(diaEscolhido.data, diaEscolhido.frase)}, às {hh(inicio)}</p>
                  <p className="pub-escolha-sub">{listaE(procs.map(p => p.nome))} · até {hh(inicio + duracao)} · {reais(total)}</p>
                </div>
                {erro && <p className="pub-erro" role="alert">{erro}</p>}
                <label className="pub-campo">
                  <span>Nome</span>
                  <input value={nome} onChange={e => setNome(e.target.value)} required minLength={2} maxLength={80} autoComplete="name" />
                </label>
                <label className="pub-campo">
                  <span>WhatsApp com DDD</span>
                  <input value={telefone} onChange={e => setTelefone(e.target.value)} required inputMode="tel" autoComplete="tel" placeholder="(44) 99999-0000" maxLength={30} />
                </label>
                <label className="pub-campo">
                  <span>Observação (opcional)</span>
                  <textarea value={obs} onChange={e => setObs(e.target.value)} maxLength={200} rows={2} />
                </label>
                {/* campo escondido contra robôs */}
                <label className="pub-escondido" aria-hidden="true">
                  Site<input tabIndex={-1} autoComplete="off" value={site} onChange={e => setSite(e.target.value)} />
                </label>
                <p className="pub-nota">Seu nome e WhatsApp ficam só com a Rafaela, para falar com você sobre o horário.</p>
                <button type="submit" className="pub-btn largo" disabled={enviando}>{enviando ? 'Marcando…' : 'Confirmar agendamento'}</button>
              </form>
            )}

            {passo === 'pronto' && agendado && (
              <section className="pub-pronto">
                <span className="pub-pronto-ico"><IconeCheck /></span>
                <h1 className="pub-titulo" tabIndex={-1} ref={tituloRef}>Horário marcado, {agendado.nome}!</h1>
                <p className="pub-pronto-hora">{quando(agendado.data, agendado.frase)}, às {hh(agendado.inicio)}</p>
                <p className="pub-texto">{listaE(agendado.procedimentos)}, até {hh(agendado.fim)}.</p>
                {whats && <p className="pub-texto">Se precisar mudar ou desmarcar, é só chamar a Rafaela no WhatsApp.</p>}
                <div className="pub-pronto-acoes">
                  {whats && <a className="pub-btn" href={whats} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>}
                  <button type="button" className="pub-btn secundario" onClick={recomecar}>Marcar outro horário</button>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {pagina?.endereco && <p className="pub-endereco">{pagina.endereco}</p>}
    </div>
  );
}
