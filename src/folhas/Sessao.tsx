'use client';
/**
 * Registro da sessão: áreas tratadas (no mapa), parâmetros do aparelho, reação, dor e redução de pelos.
 * "Repetir da última vez" copia os parâmetros da sessão anterior da mesma área.
 * O rascunho sobrevive a uma ida à câmera (fica guardado enquanto o app está aberto).
 */
import { useState } from 'react';
import { useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { acaoEvolucao } from '@/cliente/evolucao';
import { areasPeloNome, nomeArea, nomeReacao, REACOES, textoParametros, type Parametros } from '@/lib/evolucao';
import { dataCompleta } from '@/lib/tempo';
import { primeiroNome } from '@/lib/texto';
import type { AtendimentoDTO, EvolucaoDTO, SaudeAtendimentoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';
import { MapaCorpo } from '@/componentes/MapaCorpo';
import { Alertas } from '@/telas/evolucao/Alertas';

interface Item { area: string; parametros: Parametros; reacoes: string[]; dor: number | null; reducao: number | null; nota: string }

const rascunhos = new Map<string, Item[]>();

const itemVazio = (area: string): Item => ({ area, parametros: {}, reacoes: [], dor: null, reducao: null, nota: '' });

export function FolhaSessao({ atendimentoId }: { atendimentoId: string }) {
  const { fechar, abrir, mudar, avisar } = useApp();
  const { dados: at } = useDados<{ atendimento: AtendimentoDTO }>(`/api/atendimentos/${atendimentoId}`);
  const { dados: saude } = useDados<SaudeAtendimentoDTO>(`/api/atendimentos/${atendimentoId}/saude`);
  const a = at?.atendimento;
  const { dados: evo } = useDados<EvolucaoDTO>(a ? `/api/clientes/${a.clienteId}/evolucao` : null);
  const [itens, setItensEstado] = useState<Item[] | null>(() => rascunhos.get(atendimentoId) ?? null);
  const [enviando, setEnviando] = useState(false);

  if (!a || !saude) return <Folha titulo="Registro da sessão" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;

  const nome = primeiroNome(a.cliente);
  const ehLed = saude.categorias.includes('led');
  const inicial: Item[] = saude.registros.length
    ? saude.registros.map(r => ({ area: r.area, parametros: r.parametros ?? {}, reacoes: r.reacoes, dor: r.dor, reducao: r.reducao, nota: r.nota ?? '' }))
    : [...new Set(a.procedimentos.flatMap(p => areasPeloNome(p.nome)))].map(itemVazio);
  const lista = itens ?? inicial;
  const setItens = (novo: Item[]) => { rascunhos.set(atendimentoId, novo); setItensEstado(novo); };
  const mudarItem = (area: string, m: Partial<Item>) => setItens(lista.map(i => (i.area === area ? { ...i, ...m } : i)));
  const alternarArea = (area: string) => setItens(lista.some(i => i.area === area) ? lista.filter(i => i.area !== area) : [...lista, itemVazio(area)]);

  const contagem: Record<string, number> = {};
  for (const s of evo?.sessoesPorArea ?? []) contagem[s.area] = s.sessoes;
  // a sessão de hoje ainda não está gravada: conta como a próxima
  const jaGravadas = new Set(saude.registros.map(r => r.area));
  const numeroSessao = (area: string) => (contagem[area] ?? 0) + (jaGravadas.has(area) ? 0 : 1);

  const salvar = async (depois?: () => void) => {
    if (enviando) return;
    setEnviando(true);
    const r = await mudar(() => acaoEvolucao({
      acao: 'registros', atendimentoId,
      itens: lista.map(i => ({
        area: i.area,
        parametros: { energia: i.parametros.energia?.trim() || null, ponteira: i.parametros.ponteira?.trim() || null, passadas: i.parametros.passadas ?? null, outros: i.parametros.outros?.trim() || null },
        reacoes: i.reacoes, dor: i.dor, reducao: ehLed ? i.reducao : null, nota: i.nota.trim() || null,
      })),
    }));
    setEnviando(false);
    if (!r) return;
    rascunhos.delete(atendimentoId);
    if (depois) depois();
    else { fechar(); avisar({ texto: `Sessão de ${nome} registrada.` }); }
  };

  const tirarFoto = (area: string | null) => void salvar(() => abrir({ tipo: 'camera', clienteId: a.clienteId, atendimentoId, area, voltar: { tipo: 'sessao', atendimentoId } }));

  return (
    <Folha titulo={`Sessão de ${nome}`} onFechar={fechar} classe="folha-form folha-sessao"
      rodape={<button className="btn-primario largo" disabled={enviando} onClick={() => void salvar()}>{lista.length ? 'Salvar sessão' : 'Salvar sem áreas'}</button>}>
      <p className="folha-lead">{a.rotulo}, {dataCompleta(a.data).toLowerCase()}.</p>
      <Alertas alertas={saude.alertas} compacto />

      <section className="sessao-bloco">
        <h3 className="bloco-titulo">Áreas tratadas</h3>
        <MapaCorpo rotulo="Áreas tratadas" marcadas={lista.map(i => i.area)} contagem={contagem} onTocar={alternarArea} />
        <p className="campo-dica">Toque nas áreas. O número é quantas sessões cada área já teve.</p>
      </section>

      {lista.map(i => {
        const ultima = saude.ultimos[i.area];
        const n = numeroSessao(i.area);
        return (
          <section key={i.area} className="sessao-area" aria-labelledby={`area-${i.area}`}>
            <header className="sessao-area-topo">
              <h3 id={`area-${i.area}`}>{nomeArea(i.area)}</h3>
              <span className="sessao-n">{n}ª sessão</span>
              <button className="icon-texto" onClick={() => alternarArea(i.area)} aria-label={`Tirar ${nomeArea(i.area)}`}>Tirar</button>
            </header>
            {ultima?.parametros && (
              <button className="repetir" onClick={() => mudarItem(i.area, { parametros: { ...ultima.parametros } })}>
                <span>Repetir da última vez</span>
                <span className="repetir-sub">{textoParametros(ultima.parametros)}{ultima.reacoes.length ? `. Reação: ${ultima.reacoes.map(nomeReacao).join(', ').toLowerCase()}` : ''}</span>
              </button>
            )}
            <div className="sessao-campos">
              <label className="campo"><span>Energia</span>
                <input value={i.parametros.energia ?? ''} maxLength={40} placeholder="Ex.: 18 J/cm²" onChange={e => mudarItem(i.area, { parametros: { ...i.parametros, energia: e.target.value } })} />
              </label>
              <label className="campo"><span>Ponteira</span>
                <input value={i.parametros.ponteira ?? ''} maxLength={40} placeholder="Ex.: 12 mm" onChange={e => mudarItem(i.area, { parametros: { ...i.parametros, ponteira: e.target.value } })} />
              </label>
              <div className="campo"><span id={`pass-${i.area}`}>Passadas</span>
                <div className="passo-valor" role="group" aria-labelledby={`pass-${i.area}`}>
                  <button className="btn-passo" onClick={() => mudarItem(i.area, { parametros: { ...i.parametros, passadas: Math.max(0, (i.parametros.passadas ?? 1) - 1) || null } })} aria-label="Menos uma passada">−</button>
                  <output className="passo-numero">{i.parametros.passadas ?? '–'}</output>
                  <button className="btn-passo" onClick={() => mudarItem(i.area, { parametros: { ...i.parametros, passadas: Math.min(50, (i.parametros.passadas ?? 0) + 1) } })} aria-label="Mais uma passada">+</button>
                </div>
              </div>
              <label className="campo"><span>Outros ajustes</span>
                <input value={i.parametros.outros ?? ''} maxLength={200} placeholder="Ex.: pulso 30 ms, resfriamento 3" onChange={e => mudarItem(i.area, { parametros: { ...i.parametros, outros: e.target.value } })} />
              </label>
            </div>

            <div className="campo"><span id={`reac-${i.area}`}>Reação na hora</span>
              <div className="chips-linha" role="group" aria-labelledby={`reac-${i.area}`}>
                {REACOES.map(r => {
                  const ligado = r.k === 'nenhuma' ? i.reacoes.length === 0 : i.reacoes.includes(r.k);
                  return (
                    <button key={r.k} className={`chip pequeno${ligado ? ' ligado' : ''}`} aria-pressed={ligado}
                      onClick={() => mudarItem(i.area, { reacoes: r.k === 'nenhuma' ? [] : ligado ? i.reacoes.filter(x => x !== r.k) : [...i.reacoes, r.k] })}>{r.nome}</button>
                  );
                })}
              </div>
            </div>

            <div className="campo"><span id={`dor-${i.area}`}>Dor (0 a 10)</span>
              <div className="escala-dor" role="radiogroup" aria-labelledby={`dor-${i.area}`}>
                {Array.from({ length: 11 }, (_, n) => (
                  <button key={n} role="radio" aria-checked={i.dor === n} className={`dor-n${i.dor === n ? ' ligado' : ''}`} style={{ '--n': n } as React.CSSProperties}
                    onClick={() => mudarItem(i.area, { dor: i.dor === n ? null : n })}>{n}</button>
                ))}
              </div>
            </div>

            {ehLed && (
              <div className="campo"><span id={`red-${i.area}`}>Redução dos pelos até agora</span>
                <div className="chips-linha" role="radiogroup" aria-labelledby={`red-${i.area}`}>
                  {[0, 20, 40, 60, 80, 90].map(p => (
                    <button key={p} role="radio" aria-checked={i.reducao === p} className={`chip pequeno${i.reducao === p ? ' ligado' : ''}`}
                      onClick={() => mudarItem(i.area, { reducao: i.reducao === p ? null : p })}>{p === 0 ? 'Ainda não' : `${p}%`}</button>
                  ))}
                </div>
                {ultima?.reducao != null && <span className="campo-dica">Na última sessão: {ultima.reducao}%.</span>}
              </div>
            )}

            <label className="campo"><span>Observação</span>
              <textarea rows={2} maxLength={300} value={i.nota} onChange={e => mudarItem(i.area, { nota: e.target.value })} />
            </label>
            <button className="link-btn" onClick={() => tirarFoto(i.area)}>Salvar e tirar foto de {nomeArea(i.area).toLowerCase()}</button>
          </section>
        );
      })}
      {saude.fotos > 0 && <p className="folha-nota">{saude.fotos} {saude.fotos === 1 ? 'foto' : 'fotos'} nesta sessão.</p>}
    </Folha>
  );
}
