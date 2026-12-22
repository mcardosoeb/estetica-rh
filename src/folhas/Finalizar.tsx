'use client';
/**
 * Finalizar: valor já preenchido; um toque na forma de pagamento finaliza.
 * Se a cliente foi mais rápida que o previsto, já vem marcado "Lembrar N min" (dá para desmarcar).
 * Se ficou mais lenta que o tempo salvo nas últimas vezes, pergunta (vem desmarcado).
 */
import { useMemo, useState } from 'react';
import { useAcoes } from '@/cliente/acoes';
import { useDados } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import { rascunhoRetorno } from '@/cliente/rascunho';
import { centavosDeTexto, reais } from '@/lib/dinheiro';
import { lerDia } from '@/lib/dia';
import type { AvaliacaoFim } from '@/lib/duracao';
import { fraseDia, hh, paraLocal } from '@/lib/tempo';
import { primeiroNome } from '@/lib/texto';
import type { AtendimentoDTO, DiaDTO, Pagamento } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';
import { CamposHorario } from './comum';
import { APP } from '@/lib/config';
import { textoCuidados } from '@/lib/evolucao';
import { linkWhatsApp } from '@/lib/texto';
import type { SaudeAtendimentoDTO } from '@/lib/tipos';

interface Detalhe { atendimento: AtendimentoDTO; previa: AvaliacaoFim | null }

export function FolhaFinalizar({ id, iniciarDepois }: { id: string; iniciarDepois: string | null }) {
  const { fechar, abrir, setRascunho } = useApp();
  const agora = useAgora();
  const local = paraLocal(agora);
  const [horarios, setHorarios] = useState<{ inicio: number; fim: number } | null>(null);
  const { dados: base } = useDados<Detalhe>(`/api/atendimentos/${id}`);
  // ficou aberto desde outro dia: considera o tempo previsto (ela pode corrigir)
  const b = base?.atendimento;
  const ficouAberto = !!b && b.status === 'em_atendimento' && b.data !== local.data && b.realInicio != null;
  const efetivos = horarios ?? (ficouAberto ? { inicio: b.realInicio!, fim: b.realInicio! + (b.fim - b.inicio) } : null);
  const { dados: comHorarios } = useDados<Detalhe>(efetivos ? `/api/atendimentos/${id}?real_inicio=${efetivos.inicio}&real_fim=${efetivos.fim}` : null);
  const dados = efetivos ? (comHorarios ?? base) : base;
  const { dados: dia } = useDados<DiaDTO>(`/api/dia?data=${local.data}`);
  const acoes = useAcoes();
  const [valorTexto, setValorTexto] = useState<string | null>(null);
  const [valor, setValor] = useState<number | null>(null);
  const [lembrar, setLembrar] = useState(true);
  const [atualizar, setAtualizar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  // agendar o retorno: depois de finalizar, abre o Marcar com a mesma cliente, na escolha do procedimento
  const [retorno, setRetorno] = useState(false);
  // evolução: registrar a sessão logo depois e mandar os cuidados pelo WhatsApp
  const { dados: saude } = useDados<SaudeAtendimentoDTO>(`/api/atendimentos/${id}/saude`);
  const tratamento = !!saude && saude.categorias.some(c => c !== 'outro');
  const [registrar, setRegistrar] = useState(false);
  const [cuidados, setCuidados] = useState(false);

  const a = dados?.atendimento;
  const proxima = useMemo(() => {
    if (!dia) return null;
    const l = lerDia(dia.atendimentos.filter(x => x.id !== id), local.min);
    return l.proxima;
  }, [dia, id, local.min]);
  const depois = iniciarDepois ? dia?.atendimentos.find(x => x.id === iniciarDepois) ?? null : null;

  if (!a) return <Folha titulo="Finalizar" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;

  const nome = primeiroNome(a.cliente);
  const preco = valor ?? a.valor ?? a.preco;
  const ehHoje = a.data === local.data;
  const naoIniciado = a.realInicio == null;
  const inicioReal = efetivos?.inicio ?? a.realInicio;
  const fimReal = efetivos?.fim ?? (a.status === 'em_atendimento' && ehHoje ? Math.floor(local.min) : null);
  const previa = dados?.previa;

  const querRegistrar = registrar;
  const linkCuidados = a && saude ? linkWhatsApp(a.telefone, textoCuidados(primeiroNome(a.cliente), a.rotulo, saude.cuidados, APP.marca)) : null;

  const enviar = async (pagamento: Pagamento) => {
    if (enviando) return;
    setEnviando(true);
    // a janela do WhatsApp abre no toque (depois de esperar a internet, o celular bloquearia)
    const janela = cuidados && linkCuidados ? window.open('', '_blank') : null;
    const ok = await acoes.finalizar(a, {
      valor: preco,
      pagamento,
      realInicio: efetivos?.inicio ?? null,
      realFim: efetivos?.fim ?? null,
      lembrarMaisRapido: previa?.lembrarMaisRapido && lembrar ? previa.lembrarMaisRapido : null,
      atualizarPara: previa?.perguntarAtualizar && atualizar ? previa.perguntarAtualizar : null,
    }, {
      proxima: proxima && proxima.id !== a.id ? proxima : null, iniciarDepois: depois,
      registrar: tratamento && !querRegistrar && !saude?.registros.length ? () => abrir({ tipo: 'sessao', atendimentoId: a.id }) : null,
    });
    if (!ok) { setEnviando(false); janela?.close(); return; }
    if (janela && linkCuidados) janela.location.href = linkCuidados;
    // agendar o retorno, se ela marcou, vem primeiro; o registro fica no card do atendimento
    if (querRegistrar && !retorno) {
      abrir({ tipo: 'sessao', atendimentoId: a.id });
    } else if (retorno) {
      setRascunho(rascunhoRetorno(a));
      abrir({ tipo: 'marcar' });
    }
  };

  const confirmarValor = () => {
    if (valorTexto === null) return;
    const c = centavosDeTexto(valorTexto);
    if (c != null) setValor(c);
    setValorTexto(null);
  };

  return (
    <Folha titulo={`Finalizar ${nome}`} onFechar={fechar} classe="folha-finalizar">
      {depois && <p className="folha-contexto">Depois, {primeiroNome(depois.cliente)} começa.</p>}
      <p className="folha-lead">
        {a.rotulo}{ehHoje ? '' : `, ${fraseDia(a.data, local.data)}`}.{' '}
        {inicioReal != null && fimReal != null ? `Das ${hh(inicioReal)} às ${hh(fimReal)}, ${Math.max(0, Math.round(fimReal - inicioReal))} min.` : naoIniciado ? `Marcado das ${hh(a.inicio)} às ${hh(a.fim)}. Não foi iniciado.` : ''}
      </p>
      {ficouAberto && !horarios && <p className="folha-nota">Ficou aberto. Considerei o tempo previsto; se foi diferente, corrija os horários.</p>}

      <div className="linha-valor">
        <span className="valor-rotulo">Valor</span>
        <div className="valor-ctrl">
          <button className="btn-passo" onClick={() => setValor(Math.max(0, preco - 1000))} aria-label="Diminuir 10 reais">−</button>
          {valorTexto === null ? (
            <button className="valor" onClick={() => setValorTexto(String(preco / 100).replace('.', ','))} aria-label={`Valor ${reais(preco)}. Tocar para digitar`}>{reais(preco)}</button>
          ) : (
            <input className="valor valor-campo" inputMode="decimal" autoFocus value={valorTexto} aria-label="Valor em reais"
              onChange={e => setValorTexto(e.target.value)} onBlur={confirmarValor} onKeyDown={e => { if (e.key === 'Enter') confirmarValor(); }} />
          )}
          <button className="btn-passo" onClick={() => setValor(preco + 1000)} aria-label="Aumentar 10 reais">+</button>
        </div>
      </div>

      {previa?.lembrarMaisRapido && (
        <label className="lembrar">
          <input type="checkbox" checked={lembrar} onChange={e => setLembrar(e.target.checked)} />
          <span>Lembrar {previa.lembrarMaisRapido} min para {nome} na próxima vez</span>
        </label>
      )}
      {previa?.perguntarAtualizar && (
        <label className="lembrar">
          <input type="checkbox" checked={atualizar} onChange={e => setAtualizar(e.target.checked)} />
          <span>{nome} passou do tempo salvo nas últimas vezes. Usar {previa.perguntarAtualizar} min daqui para frente?</span>
        </label>
      )}
      {previa && !previa.valida && (inicioReal != null) && (
        <p className="folha-nota">Esse tempo parece fora do normal para {a.rotulo}. Ele fica registrado, mas não entra na conta do tempo de {nome}.</p>
      )}

      <label className="lembrar">
        <input type="checkbox" checked={retorno} onChange={e => setRetorno(e.target.checked)} />
        <span>Agendar o retorno de {nome}</span>
      </label>

      {tratamento && (
        <label className="lembrar">
          <input type="checkbox" checked={querRegistrar} onChange={e => setRegistrar(e.target.checked)} />
          <span>{saude?.registros.length ? 'Revisar o registro da sessão' : 'Registrar a sessão (áreas, parâmetros, reação)'}</span>
        </label>
      )}
      {linkCuidados && tratamento && (
        <label className="lembrar">
          <input type="checkbox" checked={cuidados} onChange={e => setCuidados(e.target.checked)} />
          <span>Mandar os cuidados para {nome} no WhatsApp</span>
        </label>
      )}

      <p className="pergunta" id="como-pagou">Como pagou?</p>
      <div className="grade-pagamento" role="group" aria-labelledby="como-pagou">
        <button className="pagamento" disabled={enviando} onClick={() => void enviar('pix')}>Pix</button>
        <button className="pagamento" disabled={enviando} onClick={() => void enviar('dinheiro')}>Dinheiro</button>
        <button className="pagamento" disabled={enviando} onClick={() => void enviar('cartao')}>Cartão</button>
        <button className="pagamento depois" disabled={enviando} onClick={() => void enviar('depois')}>Pagar depois</button>
      </div>

      {horarios ? (
        <div className="bloco-corrigir">
          <CamposHorario inicio={horarios.inicio} fim={horarios.fim} onInicio={m => setHorarios({ ...horarios, inicio: m })} onFim={m => setHorarios({ ...horarios, fim: m })} />
          <button className="link-btn" onClick={() => setHorarios(null)}>Usar os horários registrados</button>
        </div>
      ) : (
        <button className="link-btn" onClick={() => setHorarios({ inicio: inicioReal ?? a.inicio, fim: fimReal ?? a.fim })}>{naoIniciado ? 'Informar os horários' : 'Corrigir horários'}</button>
      )}
    </Folha>
  );
}
