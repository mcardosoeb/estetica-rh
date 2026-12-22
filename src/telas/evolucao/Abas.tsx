'use client';
/** Abas da evolução na tela da cliente: Saúde, Evolução, Fotos e Termos. */
import { useApp, useAgora } from '@/cliente/app';
import { acaoEvolucao, urlFoto } from '@/cliente/evolucao';
import { useRascunhoDaCliente } from './marcar';
import {
  CATEGORIAS, FOTOTIPOS, MODELOS_TERMO, nomeArea, nomeReacao, PERGUNTAS, textoParametros,
} from '@/lib/evolucao';
import { dataCurta, diasEntre, msDe, paraLocal } from '@/lib/tempo';
import { plural, primeiroNome } from '@/lib/texto';
import type { EvolucaoDTO, FotoDTO, RegistroDTO } from '@/lib/tipos';
import { MapaCorpo } from '@/componentes/MapaCorpo';
import { Alertas } from './Alertas';
import { EnviarFicha } from './EnviarFicha';
import { GraficoPele } from './GraficoPele';

/* ------------------------------------------------------------------ Saúde */

export function AbaSaude({ e }: { e: EvolucaoDTO }) {
  const { abrir, mudar, avisar } = useApp();
  const nome = primeiroNome(e.nome);
  const f = e.ficha;
  if (!f) {
    return (
      <div className="aba-vazia">
        <p className="aba-vazia-titulo">{nome} ainda não tem ficha de saúde</p>
        <p className="secao-texto">Alergias, remédios, gestação e fototipo. Com a ficha, o app avisa quando algo pede cuidado antes de um procedimento.</p>
        <div className="cliente-acao"><button className="btn-primario" onClick={() => abrir({ tipo: 'ficha', clienteId: e.clienteId })}>Preencher agora</button></div>
        <EnviarFicha clienteId={e.clienteId} nome={nome} telefone={e.telefone} />
      </div>
    );
  }
  const sims = PERGUNTAS.filter(p => f.respostas[p.k]?.sim);
  const fototipo = f.fototipo ? FOTOTIPOS[f.fototipo - 1] : null;
  return (
    <div className="aba-saude">
      {f.origem === 'cliente' && !f.conferida && (
        <div className="faixa faixa-aviso">
          <p>{nome} preencheu a ficha sozinha em {dataCurta(f.atualizadaEm)}. Confira as respostas.</p>
          <div className="linha-botoes">
            <button className="btn-primario pequeno" onClick={async () => { if (await mudar(() => acaoEvolucao({ acao: 'conferir_ficha', clienteId: e.clienteId }))) avisar({ texto: 'Ficha conferida.' }); }}>Está certa</button>
            <button className="btn-secundario" onClick={() => abrir({ tipo: 'ficha', clienteId: e.clienteId })}>Corrigir</button>
          </div>
        </div>
      )}
      {f.vencida && <div className="faixa"><p>Ficha de {dataCurta(f.atualizadaEm)}, com mais de 6 meses. Vale atualizar.</p></div>}
      <Alertas alertas={e.alertas} />
      {!e.alertas.length && <p className="saude-ok">Nada na ficha pede cuidado especial.</p>}

      <dl className="saude-resumo">
        <div><dt>Fototipo</dt><dd>{fototipo ? <><span className="fototipo-cor mini" style={{ background: fototipo.cor }} aria-hidden="true" />{fototipo.nome}<span className="saude-sub">{fototipo.sub}</span></> : <span className="card-sem">Não informado</span>}</dd></div>
        <div><dt>Pele</dt><dd>{f.tipoPele ?? <span className="card-sem">Não informado</span>}</dd></div>
        <div><dt>Pelos</dt><dd>{[f.peloCor, f.peloEspessura?.toLowerCase()].filter(Boolean).join(', ') || <span className="card-sem">Não informado</span>}</dd></div>
      </dl>

      <section className="secao">
        <h2 className="secao-titulo">Respostas</h2>
        {sims.length ? (
          <ul className="saude-sims">
            {sims.map(p => <li key={p.k}><span>{p.texto}</span><b>Sim{f.respostas[p.k].detalhe ? `: ${f.respostas[p.k].detalhe}` : ''}</b></li>)}
          </ul>
        ) : null}
        <p className="secao-resumo">{sims.length ? `Não para as outras ${PERGUNTAS.length - sims.length} perguntas.` : `Não para todas as ${PERGUNTAS.length} perguntas.`} Atualizada em {dataCurta(f.atualizadaEm)}{f.origem === 'cliente' ? ', preenchida pela cliente' : ''}.</p>
        <div className="cliente-acao"><button className="btn-secundario" onClick={() => abrir({ tipo: 'ficha', clienteId: e.clienteId })}>Atualizar ficha</button></div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ Evolução */

export function AbaEvolucao({ e }: { e: EvolucaoDTO }) {
  const { abrir } = useApp();
  const agora = useAgora(60000);
  const hoje = paraLocal(agora).data;
  const marcarRetorno = useRascunhoDaCliente(e.clienteId, e.nome);
  const contagem: Record<string, number> = {};
  for (const s of e.sessoesPorArea) contagem[s.area] = s.sessoes;
  const ativos = e.planos.filter(p => p.ativo);
  const encerrados = e.planos.filter(p => !p.ativo);

  return (
    <div className="aba-evolucao">
      <section className="secao primeira">
        <div className="secao-cab">
          <h2 className="secao-titulo">Planos</h2>
          <button className="btn-texto" onClick={() => abrir({ tipo: 'plano', clienteId: e.clienteId })}>Novo plano</button>
        </div>
        {!ativos.length && <p className="secao-vazia">Sem plano. Um plano diz quantas sessões faltam e quando é a próxima.</p>}
        <ul className="planos">
          {ativos.map(p => {
            const atraso = p.proxima ? diasEntre(p.proxima, hoje) : 0;
            return (
              <li key={p.id} className={`plano${p.concluido ? ' concluido' : ''}${p.atrasada ? ' atrasada' : ''}`}>
                <button className="plano-cab" onClick={() => abrir({ tipo: 'plano', clienteId: e.clienteId, id: p.id })}>
                  <span className="plano-area">{nomeArea(p.area)}</span>
                  <span className="plano-conta">{p.concluido ? 'Concluído' : `Sessão ${Math.min(p.feitas + 1, p.total)} de ${p.total}`}</span>
                </button>
                <div className="plano-barra" role="img" aria-label={`${p.feitas} de ${p.total} sessões feitas`}>
                  {Array.from({ length: p.total }, (_, i) => <span key={i} className={i < p.feitas ? 'feita' : ''} />)}
                </div>
                <p className="plano-sub">
                  {CATEGORIAS.find(c => c.k === p.categoria)?.nome}, a cada {p.intervaloDias} dias.
                  {p.proxima && !p.concluido ? (atraso > 0 ? ` A próxima já podia ter sido em ${dataCurta(p.proxima)}.` : ` Próxima a partir de ${dataCurta(p.proxima)}.`) : ''}
                  {p.meta ? ` Meta: ${p.meta}.` : ''}
                </p>
                {!p.concluido && <button className="btn-secundario pequeno-btn" onClick={() => marcarRetorno(p.proxima && p.proxima > hoje ? p.proxima : null)}>Marcar a próxima</button>}
              </li>
            );
          })}
        </ul>
        {encerrados.length > 0 && <p className="secao-resumo">{encerrados.length} {plural(encerrados.length, 'plano encerrado', 'planos encerrados')}: {encerrados.map(p => nomeArea(p.area)).join(', ')}.</p>}
      </section>

      <section className="secao">
        <h2 className="secao-titulo">Sessões por área</h2>
        {e.sessoesPorArea.length ? (
          <div className="mapa-e-lista">
            <MapaCorpo rotulo="Sessões por área" contagem={contagem} marcadas={[]} />
            <ul className="lista-areas">
              {e.sessoesPorArea.map(s => (
                <li key={s.area}><span className="escolha-titulo">{nomeArea(s.area)}</span><span className="escolha-sub">{s.sessoes} {plural(s.sessoes, 'sessão', 'sessões')}, a última em {dataCurta(s.ultima)}</span></li>
              ))}
            </ul>
          </div>
        ) : <p className="secao-vazia">Nenhuma sessão registrada ainda. No card do atendimento, toque em Registrar sessão.</p>}
      </section>

      <section className="secao">
        <div className="secao-cab">
          <h2 className="secao-titulo">Pele</h2>
          <button className="btn-texto" onClick={() => abrir({ tipo: 'avaliacao', clienteId: e.clienteId })}>Dar notas</button>
        </div>
        {e.avaliacoes.length ? <GraficoPele avaliacoes={e.avaliacoes} /> : <p className="secao-vazia">Sem notas da pele. Dê notas de 0 a 5 para manchas, acne, poros e outros; com duas avaliações, aparece a evolução.</p>}
      </section>

      <section className="secao">
        <h2 className="secao-titulo">Linha do tempo</h2>
        <LinhaDoTempoCliente e={e} />
      </section>
    </div>
  );
}

type Evento =
  | { tipo: 'sessao'; data: string; registros: RegistroDTO[]; fotos: FotoDTO[] }
  | { tipo: 'fotos'; data: string; fotos: FotoDTO[] }
  | { tipo: 'pele'; data: string; id: string; resumo: string }
  | { tipo: 'termo'; data: string; id: string; titulo: string; cancelado: boolean }
  | { tipo: 'ficha'; data: string; quem: 'app' | 'cliente' };

function LinhaDoTempoCliente({ e }: { e: EvolucaoDTO }) {
  const { abrir } = useApp();
  const eventos: Evento[] = [];
  const porAtendimento = new Map<string, RegistroDTO[]>();
  for (const r of e.registros) porAtendimento.set(r.atendimentoId, [...(porAtendimento.get(r.atendimentoId) ?? []), r]);
  const fotosUsadas = new Set<string>();
  for (const [at, regs] of porAtendimento) {
    const fotos = e.fotos.filter(f => f.atendimentoId === at);
    fotos.forEach(f => fotosUsadas.add(f.id));
    eventos.push({ tipo: 'sessao', data: regs[0].data, registros: regs, fotos });
  }
  const soltas = new Map<string, FotoDTO[]>();
  for (const f of e.fotos) if (!fotosUsadas.has(f.id)) soltas.set(f.data, [...(soltas.get(f.data) ?? []), f]);
  for (const [data, fotos] of soltas) eventos.push({ tipo: 'fotos', data, fotos });
  for (const a of e.avaliacoes) eventos.push({ tipo: 'pele', data: a.data, id: a.id, resumo: Object.entries(a.notas).map(([k, n]) => `${k === 'linhas' ? 'linhas' : k} ${n}`).join(', ') });
  for (const t of e.termos) eventos.push({ tipo: 'termo', data: paraLocal(msDe(t.assinadoEm)).data, id: t.id, titulo: t.titulo, cancelado: !!t.revogadoEm });
  if (e.ficha) eventos.push({ tipo: 'ficha', data: e.ficha.atualizadaEm, quem: e.ficha.origem });
  eventos.sort((a, b) => b.data.localeCompare(a.data));
  if (!eventos.length) return <p className="secao-vazia">Sessões, fotos, notas da pele e termos aparecem aqui, do mais recente para o mais antigo.</p>;

  return (
    <ol className="tempo-cliente">
      {eventos.map((ev, i) => (
        <li key={i} className={`evt evt-${ev.tipo}`}>
          <span className="evt-data">{dataCurta(ev.data)}</span>
          <div className="evt-corpo">
            {ev.tipo === 'sessao' && (
              <>
                <p className="evt-titulo">{ev.registros[0].procedimento}</p>
                <ul className="evt-areas">
                  {ev.registros.map(r => (
                    <li key={r.id}>
                      <b>{nomeArea(r.area)}</b>
                      {[textoParametros(r.parametros), r.reacoes.length ? r.reacoes.map(nomeReacao).join(', ').toLowerCase() : null, r.dor != null ? `dor ${r.dor}` : null, r.reducao != null ? `${r.reducao}% menos pelos` : null]
                        .filter(Boolean).map(t => <span key={t}>{t}</span>)}
                      {r.nota && <span className="evt-nota">{r.nota}</span>}
                    </li>
                  ))}
                </ul>
                {ev.fotos.length > 0 && <Miniaturas fotos={ev.fotos} clienteId={e.clienteId} />}
                <button className="link-btn pequeno" onClick={() => abrir({ tipo: 'sessao', atendimentoId: ev.registros[0].atendimentoId })}>Editar sessão</button>
              </>
            )}
            {ev.tipo === 'fotos' && (<><p className="evt-titulo">{ev.fotos.length} {plural(ev.fotos.length, 'foto', 'fotos')}</p><Miniaturas fotos={ev.fotos} clienteId={e.clienteId} /></>)}
            {ev.tipo === 'pele' && (<button className="evt-botao" onClick={() => abrir({ tipo: 'avaliacao', clienteId: e.clienteId, id: ev.id })}><span className="evt-titulo">Notas da pele</span><span className="evt-sub">{ev.resumo}</span></button>)}
            {ev.tipo === 'termo' && (<button className="evt-botao" onClick={() => abrir({ tipo: 'ver-termo', id: ev.id })}><span className="evt-titulo">{ev.titulo}</span><span className="evt-sub">{ev.cancelado ? 'Assinado, depois cancelado' : 'Assinado'}</span></button>)}
            {ev.tipo === 'ficha' && <p className="evt-titulo">Ficha de saúde {ev.quem === 'cliente' ? 'preenchida pela cliente' : 'atualizada'}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Miniaturas({ fotos, clienteId }: { fotos: FotoDTO[]; clienteId: string }) {
  const { abrir } = useApp();
  return (
    <ul className="fotos-grade pequena">
      {fotos.map(f => (
        <li key={f.id}>
          <button className="foto-mini" onClick={() => abrir({ tipo: 'foto', clienteId, fotoId: f.id })}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urlFoto(f.id, true)} alt={`${nomeArea(f.area)}, ${dataCurta(f.data)}`} loading="lazy" />
            <span>{nomeArea(f.area)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ Fotos */

export function AbaFotos({ e }: { e: EvolucaoDTO }) {
  const { abrir } = useApp();
  const porArea = new Map<string, FotoDTO[]>();
  for (const f of e.fotos) porArea.set(f.area, [...(porArea.get(f.area) ?? []), f]);
  const podeComparar = [...porArea.values()].some(fs => fs.length >= 2);
  return (
    <div className="aba-fotos">
      <div className="linha-botoes cliente-acao">
        <button className="btn-primario" onClick={() => abrir({ tipo: 'camera', clienteId: e.clienteId })}>Tirar foto</button>
        {podeComparar && <button className="btn-secundario" onClick={() => abrir({ tipo: 'comparar', clienteId: e.clienteId })}>Comparar antes e depois</button>}
      </div>
      {!e.autorizaImagem && e.fotos.length > 0 && <p className="campo-dica fotos-privadas">Fotos só para acompanhar. Sem autorização de uso de imagem, não publicar.</p>}
      {!e.fotos.length && <p className="secao-vazia">Nenhuma foto ainda. Tire sempre com a mesma luz e distância; nas próximas, a foto anterior aparece por cima para ajudar.</p>}
      {[...porArea.entries()].map(([area, fotos]) => (
        <section key={area} className="secao">
          <div className="secao-cab">
            <h2 className="secao-titulo">{nomeArea(area)} <span className="secao-conta">{fotos.length}</span></h2>
            <button className="btn-texto" onClick={() => abrir({ tipo: 'camera', clienteId: e.clienteId, area })}>Nova foto</button>
          </div>
          <ul className="fotos-grade">
            {fotos.map(f => (
              <li key={f.id}>
                <button className="foto-mini" onClick={() => abrir({ tipo: 'foto', clienteId: e.clienteId, fotoId: f.id })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urlFoto(f.id, true)} alt={`${nomeArea(area)}, ${dataCurta(f.data)}`} loading="lazy" />
                  <span>{dataCurta(f.data)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Termos */

export function AbaTermos({ e }: { e: EvolucaoDTO }) {
  const { abrir } = useApp();
  const ativos = new Set(e.termos.filter(t => !t.revogadoEm).map(t => t.modelo));
  return (
    <div className="aba-termos">
      <div className={`faixa ${e.autorizaImagem ? 'faixa-ok' : ''}`}>
        <p><b>{e.autorizaImagem ? 'Pode usar as fotos nas redes.' : 'Não pode usar as fotos nas redes.'}</b> {e.autorizaImagem ? 'Autorização de uso de imagem assinada.' : 'Falta a autorização de uso de imagem.'}</p>
        {!e.autorizaImagem && <button className="btn-secundario" onClick={() => abrir({ tipo: 'termo', clienteId: e.clienteId, modelo: 'imagem' })}>Pedir autorização</button>}
      </div>
      <div className="cliente-acao"><button className="btn-primario" onClick={() => abrir({ tipo: 'termo', clienteId: e.clienteId })}>Assinar termo</button></div>
      <section className="secao">
        <h2 className="secao-titulo">Assinados</h2>
        {!e.termos.length && <p className="secao-vazia">Nenhum termo assinado.</p>}
        <ul className="lista-escolha">
          {e.termos.map(t => (
            <li key={t.id}>
              <button className={`escolha${t.revogadoEm ? ' revogado' : ''}`} onClick={() => abrir({ tipo: 'ver-termo', id: t.id })}>
                <span className="escolha-texto"><span className="escolha-titulo">{t.titulo}</span>
                  <span className="escolha-sub">Assinado em {dataCurta(paraLocal(msDe(t.assinadoEm)).data)}{t.revogadoEm ? `, cancelado em ${dataCurta(paraLocal(msDe(t.revogadoEm)).data)}` : ''}</span></span>
              </button>
            </li>
          ))}
        </ul>
        {MODELOS_TERMO.some(m => m.k !== 'imagem' && !ativos.has(m.k)) && e.termos.length > 0 && (
          <p className="secao-resumo">Faltam: {MODELOS_TERMO.filter(m => !ativos.has(m.k)).map(m => m.titulo.replace(/^.*: /, '').replace('Autorização de uso de imagem', 'uso de imagem')).join(', ')}.</p>
        )}
      </section>
    </div>
  );
}
