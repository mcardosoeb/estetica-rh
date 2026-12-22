'use client';
/** Um atendimento: Iniciar, Remarcar, Faltou, Cancelar; depois de feito, pagamento e horários. */
import Link from 'next/link';
import { TelefoneCliente } from '@/componentes/Telefone';
import { useState } from 'react';
import { useAcoes, type RespostaAtendimento } from '@/cliente/acoes';
import { pedir, useDados } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import { rascunhoRetorno, rascunhoVazio } from '@/cliente/rascunho';
import { reais } from '@/lib/dinheiro';
import { diasEntre, fraseDia, hh, minutosTexto, paraLocal } from '@/lib/tempo';
import { fraseDoPagamento, maiuscula, primeiroNome } from '@/lib/texto';
import type { AtendimentoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';
import { CamposHorario } from './comum';
import { SaudeNoCard } from '@/telas/evolucao/SaudeNoCard';

export function FolhaDetalhe({ id }: { id: string }) {
  const { fechar, abrir, setRascunho, estado, mudar, avisar } = useApp();
  const { dados } = useDados<{ atendimento: AtendimentoDTO }>(`/api/atendimentos/${id}`);
  const acoes = useAcoes();
  const agora = useAgora();
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const [corrigindo, setCorrigindo] = useState<{ inicio: number; fim: number } | null>(null);
  const [obs, setObs] = useState<string | null>(null);

  const a = dados?.atendimento;
  if (!a) return <Folha titulo="Atendimento" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;

  const local = paraLocal(agora);
  const hoje = local.data;
  const dif = diasEntre(hoje, a.data);
  const jaPassou = dif < 0 || (dif === 0 && a.fim <= local.min);
  const podeIniciar = a.status === 'marcado' && dif === 0 && !jaPassou;
  const remarcar = () => {
    setRascunho(rascunhoVazio({
      passo: 'horario', editId: a.id, clienteId: a.clienteId, clienteNome: a.cliente,
      procs: a.procedimentos.map(p => ({ id: p.id, nome: p.nome, preco: 0, tempoMedio: 0 })),
      duracao: a.fim - a.inicio, duracaoAjustada: true, data: dif >= 0 ? a.data : hoje,
    }));
    abrir({ tipo: 'marcar' });
  };
  const desvincular = async () => {
    const r = await mudar(() => pedir<RespostaAtendimento>(`/api/atendimentos/${a.id}`, { metodo: 'PATCH', corpo: { acao: 'desvincular' } }));
    if (r) { fechar(); avisar({ texto: 'Voltou a ser só um compromisso do Google Agenda.' }); }
  };

  let corpo: React.ReactNode;
  if (confirmarCancelar) {
    corpo = (
      <>
        <p className="folha-texto">Esse horário veio do seu Google Agenda. Cancelar apaga o evento de lá também.</p>
        <div className="grade-acoes">
          <button className="btn-primario" onClick={() => void acoes.cancelar(a)}>Cancelar e apagar do Google</button>
          <button className="btn-secundario" onClick={() => void desvincular()}>Só tirar do app</button>
          <button className="btn-secundario" onClick={() => setConfirmarCancelar(false)}>Voltar</button>
        </div>
      </>
    );
  } else if (a.status === 'marcado') {
    corpo = (
      <div className="grade-acoes">
        {podeIniciar && <button className="btn-primario" onClick={() => void acoes.iniciar(a)}>Iniciar</button>}
        {jaPassou && <button className="btn-primario" onClick={() => abrir({ tipo: 'finalizar', id: a.id })}>Finalizar</button>}
        <button className="btn-secundario" onClick={remarcar}>Remarcar</button>
        {dif <= 0 && <button className="btn-secundario" onClick={() => void acoes.faltou(a)}>Faltou</button>}
        <button className="btn-secundario" onClick={() => (a.convertido ? setConfirmarCancelar(true) : void acoes.cancelar(a))}>Cancelar</button>
      </div>
    );
  } else if (a.status === 'em_atendimento') {
    corpo = (
      <>
        <p className="folha-texto">Em atendimento desde {hh(a.realInicio ?? a.inicio)}.</p>
        <div className="grade-acoes"><button className="btn-primario" onClick={() => abrir({ tipo: 'finalizar', id: a.id })}>Finalizar</button></div>
      </>
    );
  } else if (a.status === 'finalizado') {
    const feito = a.realInicio != null && a.realFim != null
      ? `Feito das ${hh(a.realInicio)} às ${hh(a.realFim)}, ${minutosTexto(a.realFim - a.realInicio)}.`
      : 'Finalizado sem horário real.';
    corpo = (
      <>
        <p className="folha-texto">{feito} {a.pago ? `${reais(a.valor ?? a.preco)} ${fraseDoPagamento(a.pagamento ?? 'pix')}.` : `${reais(a.valor ?? a.preco)} a receber.`}</p>
        <div className="grade-acoes">
          <button className="btn-secundario" onClick={() => { setRascunho(rascunhoRetorno(a)); abrir({ tipo: 'marcar' }); }}>Agendar retorno</button>
        </div>
        {a.medicaoValida === false && <p className="folha-nota">Esse tempo parece um engano e não entra na conta do tempo de {primeiroNome(a.cliente)}.</p>}
        {!a.pago && (
          <>
            <p className="pergunta">Recebeu? Como pagou?</p>
            <div className="grade-pagamento">
              <button className="pagamento" onClick={() => void acoes.receber(a, 'pix')}>Pix</button>
              <button className="pagamento" onClick={() => void acoes.receber(a, 'dinheiro')}>Dinheiro</button>
              <button className="pagamento" onClick={() => void acoes.receber(a, 'cartao')}>Cartão</button>
            </div>
          </>
        )}
        {corrigindo ? (
          <div className="bloco-corrigir">
            <CamposHorario inicio={corrigindo.inicio} fim={corrigindo.fim} onInicio={m => setCorrigindo({ ...corrigindo, inicio: m })} onFim={m => setCorrigindo({ ...corrigindo, fim: m })} />
            <div className="linha-botoes">
              <button className="btn-secundario" onClick={() => setCorrigindo(null)}>Voltar</button>
              <button className="btn-primario" disabled={corrigindo.fim <= corrigindo.inicio}
                onClick={async () => { if (await acoes.corrigir(a, corrigindo.inicio, corrigindo.fim)) setCorrigindo(null); }}>Salvar horários</button>
            </div>
          </div>
        ) : (
          <button className="link-btn" onClick={() => setCorrigindo({ inicio: a.realInicio ?? a.inicio, fim: a.realFim ?? a.fim })}>Corrigir horários</button>
        )}
      </>
    );
  } else if (a.status === 'faltou') {
    corpo = (
      <>
        <p className="folha-texto">Marcada como falta.</p>
        <div className="grade-acoes"><button className="btn-secundario" onClick={remarcar}>Remarcar</button></div>
      </>
    );
  } else {
    corpo = <p className="folha-texto">Cancelado.</p>;
  }

  const google = estado?.google.conectado
    ? a.google === 'ok' ? 'No Google Agenda.' : a.google === 'pendente' ? 'Indo para o Google Agenda…' : a.google === 'erro' ? `Não foi para o Google Agenda${a.googleErro ? `: ${a.googleErro}` : '.'}` : null
    : null;

  return (
    <Folha titulo={a.cliente} onFechar={fechar} classe="folha-detalhe">
      {/* o horário em destaque; depois o que ela precisa saber da cliente */}
      <div className="card-horario">
        <p className="card-hora">{hh(a.inicio)} <span className="card-hora-ate">às {hh(a.fim)}</span></p>
        <p className="card-dia">{maiuscula(fraseDia(a.data, hoje))}, {minutosTexto(a.fim - a.inicio)}</p>
        {a.origem === 'link' && <p className="card-origem">Marcado pela cliente no link</p>}
      </div>
      <dl className="card-info">
        <div><dt>Procedimento</dt><dd>{a.rotulo}</dd></div>
        <div><dt>{a.status === 'finalizado' ? 'Valor cobrado' : 'Valor'}</dt><dd>{reais(a.status === 'finalizado' ? (a.valor ?? a.preco) : a.preco)}</dd></div>
        <div><dt>Telefone</dt><dd>{a.telefone ? <TelefoneCliente telefone={a.telefone} nome={primeiroNome(a.cliente)} /> : <span className="card-sem">Sem telefone</span>}</dd></div>
      </dl>
      <SaudeNoCard a={a} hoje={hoje} />
      <div className="folha-obs">
        {obs === null ? (
          <>
            {a.observacao && <p className="obs-texto">{a.observacao}</p>}
            <button className="link-btn" onClick={() => setObs(a.observacao ?? '')}>{a.observacao ? 'Editar observação' : 'Adicionar observação'}</button>
          </>
        ) : (
          <>
            <label className="campo">
              <span>Observação deste atendimento</span>
              <textarea value={obs} maxLength={300} rows={3} onChange={e => setObs(e.target.value)} />
            </label>
            <div className="linha-botoes">
              <button className="btn-secundario" onClick={() => setObs(null)}>Voltar</button>
              <button className="btn-primario" onClick={async () => { if (await acoes.observacao(a, obs.trim() || null)) setObs(null); }}>Salvar</button>
            </div>
          </>
        )}
      </div>
      {a.convertido && <p className="folha-nota">Veio de um compromisso do seu Google Agenda.</p>}
      {corpo}
      {google && <p className={`folha-google${a.google === 'erro' ? ' erro' : ''}`}>{google}</p>}
      <div className="detalhe-cliente">
        <Link className="link-btn" href={`/clientes/${a.clienteId}`} onClick={fechar}>Ver {primeiroNome(a.cliente)}</Link>
      </div>
    </Folha>
  );
}
