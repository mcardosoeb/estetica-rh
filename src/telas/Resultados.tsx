'use client';
/**
 * Resultados: a tela do computador. Quanto entrou, quanto falta receber, lucro (com despesas), o que rende mais
 * por hora, onde sobra horário, o que se perde com faltas e cancelamentos e o que costuma passar do horário.
 * Cada bloco tem um título que já diz a conclusão.
 */
import { useState } from 'react';
import { useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { reais } from '@/lib/dinheiro';
import {
  MIN_POR_GRUPO, porHoraTexto, textoVariacao, tituloGanho, tituloGrade, tituloPerdas, tituloPrevisto,
} from '@/lib/resultados';
import { dataValida, duracaoTexto, nomeDoDia, somarDias } from '@/lib/tempo';
import { listaE, plural } from '@/lib/texto';
import type { ModoPeriodo, ResultadosDTO } from '@/lib/tipos';
import { Carregando, ErroTela } from '@/componentes/Estados';
import { Barras, Figura, GradeLivre } from '@/componentes/Graficos';
import { Icone } from '@/componentes/Icone';
import { SecaoDespesas } from './Despesas';

interface Filtro {
  modo: ModoPeriodo;
  ref: string | null;
  ate: string | null;
}

function endereco(f: Filtro): string {
  const p = new URLSearchParams({ modo: f.modo });
  if (f.ref) p.set('ref', f.ref);
  if (f.modo === 'periodo' && f.ate) p.set('ate', f.ate);
  return `/api/resultados?${p}`;
}

/** Valores divididos entre procedimentos de uma combinação viram centavos quebrados: mostra em reais inteiros. */
const reaisInteiros = (centavos: number) => reais(Math.round(centavos / 100) * 100);

const MODOS: { modo: ModoPeriodo; nome: string }[] = [
  { modo: 'semana', nome: 'Semana' },
  { modo: 'mes', nome: 'Mês' },
  { modo: 'periodo', nome: 'Período' },
];

export function TelaResultados() {
  const { estado } = useApp();
  const [filtro, setFiltro] = useState<Filtro>({ modo: 'mes', ref: null, ate: null });
  const { dados, erro, recarregar } = useDados<ResultadosDTO>(estado ? endereco(filtro) : null);
  // ao trocar de período, o anterior continua na tela (mais apagado) até o novo chegar
  const [ultimo, setUltimo] = useState<ResultadosDTO | null>(null);
  const r = dados ?? ultimo;
  const trocar = (f: Filtro) => {
    if (dados) setUltimo(dados);
    setFiltro(f);
  };

  return (
    <div className="tela-resultados">
      <header className="res-topo">
        <h1 className="tela-titulo">Resultados</h1>
        <FiltroPeriodo filtro={filtro} r={r} onTrocar={trocar} />
      </header>
      {!r ? (erro ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando texto="Fazendo as contas…" />) : (
        <div className={`res-conteudo${dados ? '' : ' atualizando'}`} aria-busy={!dados}>
          <Conteudo r={r} />
        </div>
      )}
    </div>
  );
}

function FiltroPeriodo({ filtro, r, onTrocar }: { filtro: Filtro; r: ResultadosDTO | null; onTrocar: (f: Filtro) => void }) {
  const p = r?.periodo;
  const nomeUnidade = filtro.modo === 'semana' ? 'Semana' : 'Mês';
  return (
    <div className="res-filtro">
      <div className="alternar" role="group" aria-label="Período">
        {MODOS.map(m => (
          <button key={m.modo} className={filtro.modo === m.modo ? 'ligado' : ''} aria-pressed={filtro.modo === m.modo}
            onClick={() => onTrocar(m.modo === 'periodo'
              ? { modo: 'periodo', ref: p?.de ?? null, ate: p?.ateContado ?? null }
              : { modo: m.modo, ref: null, ate: null })}>
            {m.nome}
          </button>
        ))}
      </div>
      {filtro.modo === 'periodo' ? (
        <div className="res-datas">
          <label className="campo"><span>De</span>
            <input type="date" value={filtro.ref ?? p?.de ?? ''} max={filtro.ate ?? undefined}
              onChange={e => dataValida(e.target.value) && onTrocar({ ...filtro, ref: e.target.value })} />
          </label>
          <label className="campo"><span>Até</span>
            <input type="date" value={filtro.ate ?? p?.ateContado ?? ''} min={filtro.ref ?? undefined}
              onChange={e => dataValida(e.target.value) && onTrocar({ ...filtro, ate: e.target.value })} />
          </label>
        </div>
      ) : (
        <div className="res-navegar">
          <button className="icon-btn" aria-label={`${nomeUnidade} anterior`} disabled={!p}
            onClick={() => p && onTrocar({ ...filtro, ref: somarDias(p.de, -1) })}>
            <Icone nome="voltar" />
          </button>
          <span className="res-periodo" aria-live="polite">{p && p.modo === filtro.modo ? p.rotulo : ''}</span>
          <button className="icon-btn" aria-label={filtro.modo === 'semana' ? 'Próxima semana' : 'Próximo mês'} disabled={!p || p.emAndamento || p.futuro}
            onClick={() => p && onTrocar({ ...filtro, ref: somarDias(p.ate, 1) })}>
            <Icone nome="avancar" />
          </button>
        </div>
      )}
    </div>
  );
}

function Variacao({ v }: { v: ReturnType<typeof textoVariacao> }) {
  if (!v) return null;
  return (
    <p className="kpi-variacao">
      {v.sentido !== 'igual' && <Icone nome={v.sentido === 'mais' ? 'subiu' : 'desceu'} />}
      <span>{v.texto}</span>
    </p>
  );
}

function Conteudo({ r }: { r: ResultadosDTO }) {
  const p = r.periodo;
  const d = r.dinheiro;
  const ant = p.anterior.rotulo;
  const temAnterior = r.atendimentos.anteriorTemDados;
  const rotuloCurto = p.modo === 'mes' ? p.rotulo.toLowerCase() : p.rotulo;

  if (p.futuro) {
    return <p className="res-nota">Esse período ainda não começou. Escolha um período que já passou.</p>;
  }

  return (
    <>
      <p className="res-comparacao">
        {p.emAndamento ? 'Contas até agora. ' : ''}
        {temAnterior ? `Comparação com ${ant}${p.emAndamento ? ', até a mesma hora' : ''}.` : `Sem dados de ${ant} para comparar.`}
      </p>

      <dl className="kpis">
        <div className="kpi">
          <dt>Recebido</dt>
          <dd className="kpi-valor">{reais(d.recebido)}</dd>
          <dd><Variacao v={textoVariacao(d.recebido, d.recebidoAnterior, reais, ant, temAnterior)} /></dd>
        </div>
        <div className="kpi">
          <dt>A receber</dt>
          <dd className="kpi-valor">{reais(d.aReceber)}</dd>
          <dd className="kpi-sub">{d.aReceberQtd ? `${d.aReceberQtd} ${plural(d.aReceberQtd, 'atendimento', 'atendimentos')} deste período` : 'Tudo recebido'}</dd>
        </div>
        {d.lucro != null ? (
          <div className="kpi">
            <dt>Lucro</dt>
            <dd className="kpi-valor">{reais(d.lucro)}</dd>
            <dd className="kpi-sub">Recebido menos {reais(d.despesas)} de despesas</dd>
          </div>
        ) : (
          <div className="kpi">
            <dt>Despesas</dt>
            <dd className="kpi-valor apagado">Nenhuma</dd>
            <dd className="kpi-sub">Sem despesas lançadas, não dá para falar em lucro. <a className="link-btn" href="#despesas">Lançar despesas</a></dd>
          </div>
        )}
        <div className="kpi">
          <dt>Atendimentos</dt>
          <dd className="kpi-valor">{r.atendimentos.feitos}</dd>
          <dd><Variacao v={textoVariacao(r.atendimentos.feitos, r.atendimentos.feitosAnterior, n => String(n), ant, temAnterior)} /></dd>
          <dd className="kpi-sub">{duracaoTexto(r.tempo.atendendo)} atendendo</dd>
        </div>
      </dl>

      {(r.poucosDados || r.semFinalizar > 0) && (
        <div className="res-notas">
          {r.poucosDados && (
            <p className="res-nota">
              Ainda há poucos atendimentos finalizados neste período ({r.atendimentos.feitos}). As conclusões ficam mais seguras com mais dias de uso.
            </p>
          )}
          {r.semFinalizar > 0 && (
            <p className="res-nota">
              {r.semFinalizar === 1 ? '1 atendimento que já passou ainda não foi finalizado' : `${r.semFinalizar} atendimentos que já passaram ainda não foram finalizados`} e
              {r.semFinalizar === 1 ? ' fica' : ' ficam'} fora das contas de dinheiro. Finalize em Hoje, no aviso de pendentes.
            </p>
          )}
        </div>
      )}

      <div className="res-grade">
        <Ganho r={r} />
        <OndeSobra r={r} />
        <Estimativa r={r} />
        <Perdas r={r} />
        <Previsto r={r} />
      </div>

      <SecaoDespesas
        despesas={r.despesas}
        total={d.despesas}
        sugestoes={r.sugestoesDespesa}
        padraoData={p.emAndamento ? p.ateContado : p.ate}
        rotuloPeriodo={rotuloCurto}
      />
    </>
  );
}

/* ------------------------------------------------------------------ blocos */

function Ganho({ r }: { r: ResultadosDTO }) {
  const g = r.ganho;
  const media = g.mediaHora;
  return (
    <Figura
      titulo={tituloGanho(g.procedimentos)}
      sub="Quanto cada procedimento rende por hora de atendimento, com o tempo real quando foi medido."
      tabela={g.procedimentos.length > 0 && (
        <table className="tabela">
          <thead><tr><th>Procedimento</th><th>Atendimentos</th><th>Horas</th><th>Valor</th><th>Por hora</th></tr></thead>
          <tbody>
            {g.procedimentos.map(p => (
              <tr key={p.id}><td>{p.nome}</td><td>{p.atendimentos}</td><td>{duracaoTexto(p.minutos)}</td><td>{reaisInteiros(p.valor)}</td><td>{reaisInteiros(p.porHora)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    >
      {g.procedimentos.length === 0 ? (
        <p className="figura-vazia">Para comparar, cada procedimento precisa de pelo menos {MIN_POR_GRUPO} atendimentos finalizados no período.</p>
      ) : (
        <Barras
          descricao="Ganho por hora de cada procedimento"
          referencia={media != null && g.procedimentos.length > 1 ? { valor: media, texto: `Média: ${porHoraTexto(media)}` } : null}
          itens={g.procedimentos.map(p => ({
            id: p.id,
            rotulo: p.nome,
            sub: `${p.atendimentos} ${plural(p.atendimentos, 'atendimento', 'atendimentos')}`,
            valor: p.porHora,
            texto: `${reaisInteiros(p.porHora)}/h`,
            dica: `${p.nome}: ${porHoraTexto(p.porHora)}. ${reaisInteiros(p.valor)} em ${duracaoTexto(p.minutos)} de atendimento, ${p.atendimentos} ${plural(p.atendimentos, 'vez', 'vezes')}${p.comTempoReal < p.atendimentos ? ` (${p.comTempoReal} com tempo real)` : ''}.`,
          }))}
        />
      )}
      {g.poucos.length > 0 && (
        <p className="figura-nota">
          Com menos de {MIN_POR_GRUPO} atendimentos no período, fora da comparação: {listaE(g.poucos.map(p => `${p.nome} (${p.atendimentos})`))}.
        </p>
      )}
    </Figura>
  );
}

function OndeSobra({ r }: { r: ResultadosDTO }) {
  const t = r.tempo;
  return (
    <Figura
      titulo={tituloGrade(t.grade)}
      sub="Horário livre do expediente que passou sem atendimento, por dia da semana."
      tabela={t.grade.length > 0 && (
        <table className="tabela">
          <thead><tr><th>Dia</th><th>Manhã, por dia</th><th>Tarde, por dia</th><th>Dias contados</th></tr></thead>
          <tbody>
            {t.grade.map(l => (
              <tr key={l.diaSemana}>
                <td>{l.nome}</td>
                <td>{l.manha ? duracaoTexto(l.manha.media) : 'Fechado'}</td>
                <td>{l.tarde ? duracaoTexto(l.tarde.media) : 'Fechado'}</td>
                <td>{Math.max(l.manha?.dias ?? 0, l.tarde?.dias ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    >
      {t.grade.length === 0 ? (
        <p className="figura-vazia">Ainda não há dias de expediente que já passaram neste período.</p>
      ) : (
        <GradeLivre grade={t.grade} descricao="Horário livre por dia da semana, manhã e tarde" />
      )}
      {t.diasMaisLivres.length > 0 && (
        <p className="figura-nota">
          {t.diasMaisLivres.length === 1 ? 'Dia com mais horário livre: ' : 'Dias com mais horário livre: '}
          {t.diasMaisLivres.map(x => `${nomeDoDia(x.data).replace(/^(\S+),/, (_, d: string) => `${d.toLowerCase()},`)} (${duracaoTexto(x.livre)})`).join('; ')}.
        </p>
      )}
    </Figura>
  );
}

function Estimativa({ r }: { r: ResultadosDTO }) {
  const e = r.estimativa;
  const t = r.tempo;
  return (
    <section className="estimativa" aria-labelledby="estimativa-titulo">
      <div className="estimativa-numero">
        <p className="estimativa-rotulo">Estimativa</p>
        <p className="estimativa-valor" id="estimativa-titulo">
          {e ? <>Perto de <strong>{reais(e.valor)}</strong> a mais</> : <>Horas livres: <strong>{duracaoTexto(t.livre)}</strong></>}
        </p>
      </div>
      <div className="estimativa-texto">
        {e ? (
          <p>
            É quanto renderiam as <strong>{duracaoTexto(e.livre)}</strong> livres do período se fossem ocupadas no seu ganho médio,
            de {porHoraTexto(e.mediaHora)}. A conta usa só os espaços livres do expediente que já passaram: não entram almoço, folgas,
            compromissos pessoais, horários futuros nem os horários de faltas e cancelamentos (esses estão logo abaixo). É uma referência:
            nem todo horário livre teria cliente.
          </p>
        ) : (
          <p>Com mais atendimentos finalizados no período, o app estima quanto as horas livres poderiam render.</p>
        )}
        <p className="estimativa-base">
          De {duracaoTexto(t.disponivel)} de expediente que já passaram (sem almoço e compromissos): {duracaoTexto(t.atendendo)} atendendo,
          {' '}{duracaoTexto(t.livre)} livres e {duracaoTexto(t.perdido)} vazias por faltas e cancelamentos.
        </p>
      </div>
    </section>
  );
}

function Perdas({ r }: { r: ResultadosDTO }) {
  const p = r.perdas;
  const nenhuma = !p.faltas && !p.cancelamentos;
  return (
    <Figura titulo={tituloPerdas(p)} sub="O horário que ficou vazio conta aqui, e não nas horas livres.">
      {nenhuma ? (
        <p className="figura-vazia">Todas as clientes vieram ou avisaram com tempo de outra pessoa ocupar o horário.</p>
      ) : (
        <>
          <table className="tabela perdas">
            <thead><tr><th></th><th>Quantas</th><th>Não entrou</th></tr></thead>
            <tbody>
              <tr><th scope="row">Faltas</th><td>{p.faltas}</td><td>{reais(p.faltasValor)}</td></tr>
              <tr><th scope="row">Cancelamentos</th><td>{p.cancelamentos}</td><td>{reais(p.cancelamentosValor)}</td></tr>
            </tbody>
          </table>
          <p className="figura-nota">
            {duracaoTexto(p.minutos)} de horário ficaram vazios.
            {p.reaproveitados > 0 && ` ${p.reaproveitados === 1 ? '1 horário foi preenchido' : `${p.reaproveitados} horários foram preenchidos`} por outra cliente e não ${p.reaproveitados === 1 ? 'entra' : 'entram'} no valor.`}
          </p>
        </>
      )}
    </Figura>
  );
}

function Previsto({ r }: { r: ResultadosDTO }) {
  const grupos = r.previsto.grupos;
  const passaram = grupos.filter(g => g.passou > 0);
  const couberam = grupos.filter(g => g.passou === 0);
  const algumPassou = passaram.length > 0;
  const diferenca = (n: number) => (n > 0 ? `${n} min a mais` : n < 0 ? `${-n} min a menos` : 'no tempo marcado');
  const tabela = grupos.length > 0 && (
    <table className="tabela">
      <thead><tr><th>Procedimento</th><th>Medidos</th><th>Passou do horário</th><th>Em média</th></tr></thead>
      <tbody>
        {grupos.map(g => (
          <tr key={g.chave}><td>{g.rotulo}</td><td>{g.medidos}</td><td>{g.passou}</td><td>{diferenca(g.diferencaMedia)}</td></tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <Figura
      titulo={tituloPrevisto(grupos)}
      sub="Tempo marcado comparado com o tempo real, nos atendimentos com Iniciar e Finalizar. Passar menos de 5 minutos não conta."
      tabela={algumPassou ? tabela : undefined}
    >
      {grupos.length === 0 ? (
        <p className="figura-vazia">Para comparar, cada procedimento precisa de pelo menos {MIN_POR_GRUPO} atendimentos com o tempo medido.</p>
      ) : algumPassou ? (
        <Barras
          tom="led"
          descricao="Quantas vezes cada procedimento passou do horário marcado"
          maximo={1}
          itens={passaram.slice(0, 6).map(g => ({
            id: g.chave,
            rotulo: g.rotulo,
            sub: diferenca(g.diferencaMedia) + (g.diferencaMedia ? ', em média' : ''),
            valor: g.passou / g.medidos,
            texto: `${g.passou} de ${g.medidos}`,
            dica: `${g.rotulo}: passou do horário em ${g.passou} de ${g.medidos} atendimentos medidos; em média, ${diferenca(g.diferencaMedia)}.`,
          }))}
        />
      ) : tabela}
      {algumPassou && couberam.length > 0 && (
        <p className="figura-nota">
          {couberam.length === 1 ? 'Coube sempre no horário marcado: ' : 'Couberam sempre no horário marcado: '}
          {listaE(couberam.map(g => g.rotulo))}.
        </p>
      )}
    </Figura>
  );
}
