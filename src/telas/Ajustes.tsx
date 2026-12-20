'use client';
/** Ajustes: procedimentos, horário de atendimento, intervalo, dias especiais, link de agendamento, Google Agenda, dados e demonstração. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { limparCache, pedir, useDados } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import type { ExpedienteDia } from '@/lib/horarios';
import { dataCurta, diaSemana, hh, paraLocal, somarDias } from '@/lib/tempo';
import type { ProcedimentoDTO } from '@/lib/tipos';
import { Icone } from '@/componentes/Icone';
import { deHora, paraHora } from '@/folhas/comum';
import { SecaoGoogle } from './AjustesGoogle';
import { SecaoDados } from './AjustesDados';
import { SecaoLink } from './AjustesLink';

type Semana = Record<string, ExpedienteDia | null>;
const DIAS = [1, 2, 3, 4, 5, 6, 0];
const NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function TelaAjustes() {
  const { estado } = useApp();
  const { dados: procs } = useDados<{ procedimentos: ProcedimentoDTO[] }>('/api/procedimentos?todos=1');
  const ativos = procs?.procedimentos.filter(p => p.ativo).length ?? 0;
  return (
    <div className="tela-ajustes">
      <h1 className="tela-titulo">Ajustes</h1>
      <nav className="ajustes-indice" aria-label="Seções">
        <Link href="/ajustes/procedimentos" className="linha-link">
          <span className="escolha-texto"><span className="escolha-titulo">Procedimentos e preços</span><span className="escolha-sub">{procs ? `${ativos} em uso` : '…'}</span></span>
          <Icone nome="avancar" />
        </Link>
      </nav>
      <SecaoExpediente />
      <SecaoIntervalo />
      <SecaoDiasEspeciais />
      {estado && <SecaoLink />}
      {estado && <SecaoGoogle />}
      {estado && <SecaoDados />}
      {estado && <SecaoMundo />}
    </div>
  );
}

function SecaoExpediente() {
  const { dados } = useDados<{ expediente: Semana; intervaloEntre: number }>('/api/ajustes');
  if (!dados) return null;
  // depois de salvar, o horário novo vem do servidor e o formulário recomeça a partir dele
  return <FormExpediente key={JSON.stringify(dados.expediente)} salvo={dados.expediente} />;
}

function resumoDoDia(e: ExpedienteDia | null): string {
  if (!e) return 'Folga';
  return `${hh(e.abre)} às ${hh(e.fecha)}${e.almoco ? `, almoço ${hh(e.almoco[0])} às ${hh(e.almoco[1])}` : ''}`;
}

function diaValido(e: ExpedienteDia | null): boolean {
  return !e || (e.fecha > e.abre && (!e.almoco || (e.almoco[1] > e.almoco[0] && e.almoco[0] >= e.abre && e.almoco[1] <= e.fecha)));
}

function FormExpediente({ salvo }: { salvo: Semana }) {
  const { mudar, avisar } = useApp();
  const [semana, setSemana] = useState<Semana>(salvo);
  const [aberto, setAberto] = useState<number | null>(null);
  const mudou = JSON.stringify(semana) !== JSON.stringify(salvo);
  const atualizar = (d: number, e: ExpedienteDia | null) => setSemana({ ...semana, [d]: e });
  const valido = DIAS.every(d => diaValido(semana[d] ?? null));
  const salvar = async () => {
    const r = await mudar(() => pedir('/api/ajustes', { metodo: 'PATCH', corpo: { expediente: semana } }));
    if (r) avisar({ texto: 'Horário de atendimento salvo.' });
  };
  const hora = (rotulo: string, valor: number, mudarPara: (m: number) => void) => (
    <input type="time" aria-label={rotulo} value={paraHora(valor)} onChange={x => { const m = deHora(x.target.value); if (m != null) mudarPara(m); }} />
  );
  return (
    <section className="secao" id="expediente">
      <h2 className="secao-titulo">Horário de atendimento</h2>
      <ul className="lista-expediente">
        {DIAS.map(d => {
          const e = semana[d] ?? null;
          const aqui = aberto === d;
          return (
            <li key={d} className={`expediente-dia${aqui ? ' aberto' : ''}`}>
              <button className="expediente-linha" aria-expanded={aqui} onClick={() => setAberto(aqui ? null : d)}>
                <span className="expediente-nome">{NOMES[d]}</span>
                <span className={`expediente-resumo${e ? '' : ' folga'}${diaValido(e) ? '' : ' invalido'}`}>{resumoDoDia(e)}</span>
                <Icone nome="avancar" />
              </button>
              {aqui && (
                <div className="expediente-editar">
                  <label className="caixa">
                    <input type="checkbox" checked={!!e} onChange={x => atualizar(d, x.target.checked ? { abre: 9 * 60, fecha: 18 * 60, almoco: [12 * 60, 13 * 60] } : null)} />
                    <span>Atende {NOMES[d].toLowerCase()}</span>
                  </label>
                  {e && (
                    <>
                      <div className="expediente-horas">
                        <span>Das</span>{hora(`${NOMES[d]}, começa`, e.abre, m => atualizar(d, { ...e, abre: m }))}
                        <span>às</span>{hora(`${NOMES[d]}, termina`, e.fecha, m => atualizar(d, { ...e, fecha: m }))}
                      </div>
                      <label className="caixa">
                        <input type="checkbox" checked={!!e.almoco} onChange={x => atualizar(d, { ...e, almoco: x.target.checked ? [12 * 60, 13 * 60] : null })} />
                        <span>Almoço</span>
                      </label>
                      {e.almoco && (
                        <div className="expediente-horas">
                          <span>Das</span>{hora(`${NOMES[d]}, almoço começa`, e.almoco[0], m => atualizar(d, { ...e, almoco: [m, e.almoco![1]] }))}
                          <span>às</span>{hora(`${NOMES[d]}, almoço termina`, e.almoco[1], m => atualizar(d, { ...e, almoco: [e.almoco![0], m] }))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!valido && <p className="conflito" role="alert">Confira os horários: o fim precisa ser depois do início, e o almoço dentro do expediente.</p>}
      {mudou && (
        <div className="linha-botoes">
          <button className="btn-secundario" onClick={() => { setSemana(salvo); setAberto(null); }}>Descartar</button>
          <button className="btn-primario" disabled={!valido} onClick={() => void salvar()}>Salvar horário</button>
        </div>
      )}
    </section>
  );
}

function SecaoIntervalo() {
  const { mudar } = useApp();
  const { dados } = useDados<{ expediente: Semana; intervaloEntre: number }>('/api/ajustes');
  if (!dados) return null;
  const escolher = (m: number) => void mudar(() => pedir('/api/ajustes', { metodo: 'PATCH', corpo: { intervaloEntre: m } }));
  return (
    <section className="secao" id="intervalo">
      <h2 className="secao-titulo">Intervalo entre clientes</h2>
      <p className="secao-texto">Tempo livre que o app deixa entre um atendimento e outro ao sugerir horários.</p>
      <div className="chips-linha" role="group" aria-label="Intervalo entre clientes">
        {[0, 5, 10, 15].map(m => (
          <button key={m} className={`chip${dados.intervaloEntre === m ? ' ligado' : ''}`} aria-pressed={dados.intervaloEntre === m} onClick={() => escolher(m)}>{m === 0 ? 'Nenhum' : `${m} min`}</button>
        ))}
      </div>
    </section>
  );
}

interface DiaEspecial { data: string; folga: number; abre: number | null; fecha: number | null; almoco_ini: number | null; almoco_fim: number | null; rotulo: string | null }

function SecaoDiasEspeciais() {
  const { mudar, avisar } = useApp();
  const agora = useAgora(60000);
  const hoje = paraLocal(agora).data;
  const { dados } = useDados<{ dias: DiaEspecial[] }>('/api/dias-especiais');
  const [novo, setNovo] = useState<{ data: string; folga: boolean; abre: number; fecha: number; almoco: boolean; rotulo: string } | null>(null);
  const salvar = async () => {
    if (!novo) return;
    const r = await mudar(() => pedir('/api/dias-especiais', {
      metodo: 'POST',
      corpo: { data: novo.data, folga: novo.folga, abre: novo.abre, fecha: novo.fecha, almoco: novo.almoco ? [12 * 60 + 30, 13 * 60] : null, rotulo: novo.rotulo || null },
    }));
    if (r) { setNovo(null); avisar({ texto: `${dataCurta(novo.data)} salvo.` }); }
  };
  const remover = async (data: string) => {
    const r = await mudar(() => pedir('/api/dias-especiais', { metodo: 'DELETE', corpo: { data } }));
    if (r) avisar({ texto: `${dataCurta(data)} voltou ao horário normal.` });
  };
  return (
    <section className="secao" id="dias-especiais">
      <h2 className="secao-titulo">Dias especiais</h2>
      <p className="secao-texto">LED Day, folgas e feriados. Valem só para o dia escolhido.</p>
      <ul className="lista-simples">
        {dados?.dias.map(d => (
          <li key={d.data} className="linha-simples">
            <span className="escolha-texto">
              <span className="escolha-titulo">{NOMES[diaSemana(d.data)]}, {dataCurta(d.data)}{d.rotulo ? `: ${d.rotulo}` : ''}</span>
              <span className="escolha-sub">{d.folga ? 'Folga' : `${hh(d.abre ?? 0)} às ${hh(d.fecha ?? 0)}${d.almoco_ini != null ? `, almoço ${hh(d.almoco_ini)} às ${hh(d.almoco_fim ?? 0)}` : ', sem almoço'}`}</span>
            </span>
            <button className="btn-texto" onClick={() => void remover(d.data)}>Remover</button>
          </li>
        ))}
        {dados && dados.dias.length === 0 && !novo && <li className="secao-vazia">Nenhum dia especial marcado.</li>}
      </ul>
      {novo ? (
        <div className="form-dia">
          <label className="campo"><span>Dia</span><input type="date" min={hoje} value={novo.data} onChange={e => setNovo({ ...novo, data: e.target.value })} /></label>
          <div className="chips-linha" role="group" aria-label="Tipo">
            <button className={`chip${!novo.folga ? ' ligado' : ''}`} aria-pressed={!novo.folga} onClick={() => setNovo({ ...novo, folga: false })}>Horário diferente</button>
            <button className={`chip${novo.folga ? ' ligado' : ''}`} aria-pressed={novo.folga} onClick={() => setNovo({ ...novo, folga: true })}>Folga</button>
          </div>
          {!novo.folga && (
            <div className="expediente-horas">
              <input type="time" aria-label="Abre" value={paraHora(novo.abre)} onChange={e => { const m = deHora(e.target.value); if (m != null) setNovo({ ...novo, abre: m }); }} />
              <span>às</span>
              <input type="time" aria-label="Fecha" value={paraHora(novo.fecha)} onChange={e => { const m = deHora(e.target.value); if (m != null) setNovo({ ...novo, fecha: m }); }} />
              <label className="expediente-almoco"><input type="checkbox" checked={novo.almoco} onChange={e => setNovo({ ...novo, almoco: e.target.checked })} /><span>Almoço 12h30</span></label>
            </div>
          )}
          <label className="campo"><span>Nome (opcional)</span><input value={novo.rotulo} maxLength={40} placeholder="Ex.: LED Day" onChange={e => setNovo({ ...novo, rotulo: e.target.value })} /></label>
          <div className="linha-botoes">
            <button className="btn-secundario" onClick={() => setNovo(null)}>Voltar</button>
            <button className="btn-primario" disabled={!novo.data || (!novo.folga && novo.fecha <= novo.abre)} onClick={() => void salvar()}>Salvar dia</button>
          </div>
        </div>
      ) : (
        <button className="btn-secundario" onClick={() => setNovo({ data: somarDias(hoje, 7), folga: false, abre: 8 * 60, fecha: 19 * 60 + 30, almoco: true, rotulo: 'LED Day' })}>
          <Icone nome="mais" /><span>Adicionar dia</span>
        </button>
      )}
    </section>
  );
}

function SecaoMundo() {
  const { estado, mudar, avisar, recarregarEstado, setRascunho } = useApp();
  const router = useRouter();
  if (!estado) return null;
  const trocar = async (mundo: 'demo' | 'real') => {
    let precisaEntrar = false;
    const r = await mudar(() => pedir('/api/mundo', { metodo: 'POST', corpo: { mundo } }), { tratar: e => { if (e.codigo === 'login') { precisaEntrar = true; return true; } return false; } });
    if (precisaEntrar) { router.push('/entrar'); return; }
    if (r) {
      // nada do outro mundo fica na tela nem no aparelho
      setRascunho(null);
      limparCache();
      await recarregarEstado();
      router.push('/');
    }
  };
  const sair = async () => {
    const r = await mudar(() => pedir('/api/sair', { metodo: 'POST', corpo: {} }));
    if (r) {
      setRascunho(null);
      limparCache();
      router.push('/entrar');
    }
  };
  const reiniciar = async (tipo: 'comum' | 'led') => {
    const r = await mudar(() => pedir('/api/demo/reiniciar', { metodo: 'POST', corpo: { tipo } }));
    if (r) { limparCache(); await recarregarEstado(); avisar({ texto: tipo === 'led' ? 'Demonstração refeita com um LED Day.' : 'Demonstração refeita.' }); }
  };
  return (
    <section className="secao" id="demonstracao">
      <h2 className="secao-titulo">{estado.mundo === 'demo' ? 'Demonstração' : 'Conta'}</h2>
      {estado.mundo === 'demo' ? (
        <>
          <p className="secao-texto">Você está vendo dados fictícios{estado.demoSimulada ? ', com horário simulado para o dia ficar completo' : ''}. Nada daqui vai para a agenda real, e reiniciar não mexe no Google Agenda nem nos dados reais.</p>
          <div className="chips-linha">
            <button className="btn-secundario" onClick={() => void reiniciar('comum')}>Reiniciar com dia comum</button>
            <button className="btn-secundario" onClick={() => void reiniciar('led')}>Reiniciar com LED Day</button>
          </div>
          <button className="btn-secundario" onClick={() => void trocar('real')}>Usar a agenda real</button>
        </>
      ) : (
        <>
          {estado.usuario && <p className="secao-texto">Entrou como {estado.usuario}.</p>}
          <div className="chips-linha">
            <button className="btn-secundario" onClick={() => void trocar('demo')}>Ver a demonstração</button>
            <button className="btn-secundario" onClick={() => void sair()}>Sair</button>
          </div>
        </>
      )}
    </section>
  );
}
