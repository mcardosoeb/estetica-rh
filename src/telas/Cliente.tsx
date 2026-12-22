'use client';
/** Uma cliente: telefone, nota, tempo de cada procedimento (o diferencial), próximos e histórico. */
import Link from 'next/link';
import { useState } from 'react';
import { pedir, useDados } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import { rascunhoVazio } from '@/cliente/rascunho';
import { reais } from '@/lib/dinheiro';
import { dataCompleta, dataCurta, hh, minutosTexto, paraLocal } from '@/lib/tempo';
import { fraseDoPagamento, plural, primeiroNome } from '@/lib/texto';
import type { AtendimentoDTO, ClienteDTO, TempoClienteDTO } from '@/lib/tipos';
import { Carregando, ErroTela } from '@/componentes/Estados';
import { Icone } from '@/componentes/Icone';
import { TelefoneCliente } from '@/componentes/Telefone';
import type { EvolucaoDTO } from '@/lib/tipos';
import { AbaEvolucao, AbaFotos, AbaSaude, AbaTermos } from './evolucao/Abas';

type Aba = 'agenda' | 'saude' | 'evolucao' | 'fotos' | 'termos';
const ABAS: { k: Aba; nome: string }[] = [
  { k: 'agenda', nome: 'Agenda' }, { k: 'saude', nome: 'Saúde' }, { k: 'evolucao', nome: 'Evolução' }, { k: 'fotos', nome: 'Fotos' }, { k: 'termos', nome: 'Termos' },
];

const ORIGEM: Record<TempoClienteDTO['origem'], string> = {
  mediana: 'Pelas últimas vezes',
  manual: 'Salvo por você',
  mais_rapido: 'Lembrado: foi mais rápida',
};

export function TelaCliente({ id }: { id: string }) {
  const { abrir, setRascunho, mudar, avisar } = useApp();
  const agora = useAgora(60000);
  const { dados: c, erro, recarregar } = useDados<ClienteDTO>(`/api/clientes/${id}`);
  const [editando, setEditando] = useState<{ chave: string; minutos: number } | null>(null);
  // a aba fica no endereço (?aba=fotos): voltar para a cliente abre onde ela estava
  const [aba, setAbaEstado] = useState<Aba>(() => {
    if (typeof window === 'undefined') return 'agenda';
    const a = new URLSearchParams(window.location.search).get('aba') as Aba | null;
    return a && ABAS.some(x => x.k === a) ? a : 'agenda';
  });
  const { dados: evo } = useDados<EvolucaoDTO>(`/api/clientes/${id}/evolucao`);
  const setAba = (a: Aba) => {
    setAbaEstado(a);
    const url = new URL(window.location.href);
    if (a === 'agenda') url.searchParams.delete('aba'); else url.searchParams.set('aba', a);
    window.history.replaceState(window.history.state, '', url);
  };
  if (!c) return erro ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando texto="Abrindo…" />;

  const nome = primeiroNome(c.nome);
  const local = paraLocal(agora);
  const proximos = c.historico.filter(h => h.status === 'marcado' && (h.data > local.data || (h.data === local.data && h.fim > local.min))).reverse();
  const passados = c.historico.filter(h => !proximos.includes(h));
  const marcar = () => { setRascunho(rascunhoVazio({ clienteId: c.id, clienteNome: c.nome, habitual: c.habitual, passo: 'procedimento' })); abrir({ tipo: 'marcar' }); };
  const salvarTempo = async (chave: string, minutos: number | null) => {
    const r = await mudar(() => pedir(`/api/clientes/${id}`, { metodo: 'PATCH', corpo: { tempo: { chave, minutos } } }));
    if (r) { setEditando(null); avisar({ texto: minutos == null ? 'Tempo esquecido. Volta a valer a conta automática.' : `Salvo: ${minutos} min para ${nome}.` }); }
  };

  return (
    <div className="tela-cliente">
      <Link href="/clientes" className="link-voltar"><Icone nome="voltar" /><span>Clientes</span></Link>
      <div className="cliente-cab">
        <div>
          <h1 className="tela-titulo">{c.nome}</h1>
          <TelefoneCliente telefone={c.telefone} nome={nome} />
        </div>
        <button className="btn-texto" onClick={() => abrir({ tipo: 'editar-cliente', id: c.id })}>Editar</button>
      </div>
      {c.observacao && <p className="cliente-nota">{c.observacao}</p>}
      {evo && evo.alertas.length > 0 && aba !== 'saude' && (
        <button className={`cliente-alertas${evo.alertas.some(a => a.nivel === 'evitar') ? ' evitar' : ''}`} onClick={() => setAba('saude')}>
          <Icone nome="alerta" />
          <span>{evo.alertas.slice(0, 3).map(a => a.texto).join(', ')}{evo.alertas.length > 3 ? ` e mais ${evo.alertas.length - 3}` : ''}</span>
        </button>
      )}
      {evo && !evo.ficha && aba !== 'saude' && (
        <button className="cliente-alertas sem-ficha" onClick={() => setAba('saude')}><Icone nome="alerta" /><span>Sem ficha de saúde</span></button>
      )}
      {evo?.ficha && evo.ficha.origem === 'cliente' && !evo.ficha.conferida && aba !== 'saude' && (
        <button className="cliente-alertas sem-ficha" onClick={() => setAba('saude')}><Icone nome="alerta" /><span>Ficha preenchida pela cliente: falta conferir</span></button>
      )}
      <div className="abas-cliente" role="tablist" aria-label={`Sobre ${nome}`}>
        {ABAS.map(x => (
          <button key={x.k} role="tab" id={`aba-${x.k}`} aria-selected={aba === x.k} aria-controls="painel-cliente" className={`aba-cliente${aba === x.k ? ' atual' : ''}`} onClick={() => setAba(x.k)}>
            {x.nome}
            {x.k === 'fotos' && evo && evo.fotos.length > 0 && <span className="aba-conta">{evo.fotos.length}</span>}
          </button>
        ))}
      </div>
      <div id="painel-cliente" role="tabpanel" aria-labelledby={`aba-${aba}`}>
      {aba === 'agenda' && (<>
      {/* num bloco próprio: alinha com a coluna centralizada (um botão solto ficaria na margem da tela larga) */}
      <div className="cliente-acao"><button className="btn-primario largo-celular" onClick={marcar}>Marcar para {nome}</button></div>

      <section className="secao">
        <h2 className="secao-titulo">Tempo de cada procedimento</h2>
        {c.tempos.length === 0 && <p className="secao-vazia">Ainda não há medições suficientes. O app usa o tempo médio até {nome} ter três atendimentos do mesmo tipo.</p>}
        <ul className="lista-tempos">
          {c.tempos.map(t => (
            <li key={t.chave} className="tempo">
              <div className="tempo-principal">
                <span className="escolha-titulo">{t.rotulo}</span>
                <span className="escolha-sub">{ORIGEM[t.origem]}{t.minutos !== t.tempoMedio ? `. O normal é ${minutosTexto(t.tempoMedio)}.` : '.'}</span>
              </div>
              {editando?.chave === t.chave ? (
                <div className="tempo-editar">
                  <button className="btn-passo" onClick={() => setEditando({ ...editando, minutos: Math.max(5, editando.minutos - 5) })} aria-label="Menos 5 minutos">−</button>
                  <output className="passo-numero">{editando.minutos} min</output>
                  <button className="btn-passo" onClick={() => setEditando({ ...editando, minutos: Math.min(600, editando.minutos + 5) })} aria-label="Mais 5 minutos">+</button>
                  <button className="btn-primario pequeno" onClick={() => void salvarTempo(t.chave, editando.minutos)}>Salvar</button>
                </div>
              ) : (
                <div className="tempo-lado">
                  <span className="tempo-min">{minutosTexto(t.minutos)}</span>
                  <button className="btn-texto" onClick={() => setEditando({ chave: t.chave, minutos: t.minutos })}>Mudar</button>
                  {t.origem !== 'mediana' && <button className="btn-texto" onClick={() => void salvarTempo(t.chave, null)}>Esquecer</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {proximos.length > 0 && (
        <section className="secao">
          <h2 className="secao-titulo">Marcado</h2>
          <ul className="lista-historico">{proximos.map(h => <ItemHistorico key={h.id} h={h} onAbrir={() => abrir({ tipo: 'detalhe', id: h.id })} />)}</ul>
        </section>
      )}

      <section className="secao">
        <h2 className="secao-titulo">Histórico</h2>
        <p className="secao-resumo">
          {c.totais.atendimentos} {plural(c.totais.atendimentos, 'atendimento', 'atendimentos')}
          {c.totais.faltas ? `, ${c.totais.faltas} ${plural(c.totais.faltas, 'falta', 'faltas')}` : ''}
          {c.totais.gasto ? `, ${reais(c.totais.gasto)} pagos` : ''}
          {c.totais.aReceber ? `, ${reais(c.totais.aReceber)} a receber` : ''}
        </p>
        {passados.length === 0 && <p className="secao-vazia">Nenhum atendimento ainda.</p>}
        <ul className="lista-historico">{passados.map(h => <ItemHistorico key={h.id} h={h} onAbrir={() => abrir({ tipo: 'detalhe', id: h.id })} />)}</ul>
        {c.historico.length >= 60 && <p className="secao-vazia">Mostrando os 60 mais recentes.</p>}
      </section>
      </>)}
      {aba !== 'agenda' && !evo && <Carregando texto="Abrindo…" />}
      {aba === 'saude' && evo && <AbaSaude e={evo} />}
      {aba === 'evolucao' && evo && <AbaEvolucao e={evo} />}
      {aba === 'fotos' && evo && <AbaFotos e={evo} />}
      {aba === 'termos' && evo && <AbaTermos e={evo} />}
      </div>
    </div>
  );
}

function ItemHistorico({ h, onAbrir }: { h: AtendimentoDTO; onAbrir: () => void }) {
  let lado = '';
  if (h.status === 'finalizado') lado = h.pago ? `${reais(h.valor ?? h.preco)} ${fraseDoPagamento(h.pagamento ?? 'pix').replace(/^(no|em) /, '')}` : `${reais(h.valor ?? h.preco)} a receber`;
  else if (h.status === 'faltou') lado = 'faltou';
  else if (h.status === 'cancelado') lado = 'cancelado';
  else if (h.status === 'em_atendimento') lado = 'agora';
  const real = h.status === 'finalizado' && h.realInicio != null && h.realFim != null ? `, levou ${Math.round(h.realFim - h.realInicio)} min` : '';
  return (
    <li>
      <button className={`item-historico st-${h.status}`} onClick={onAbrir}>
        <span className="hist-data">{dataCurta(h.data)}<span className="so-leitor"> {dataCompleta(h.data)}</span></span>
        <span className="hist-texto"><span className="escolha-titulo">{h.rotulo}</span><span className="escolha-sub">{hh(h.inicio)}{real}</span></span>
        <span className="hist-lado">{lado}</span>
      </button>
    </li>
  );
}
