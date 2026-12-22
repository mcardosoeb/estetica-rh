'use client';
/** Plano de tratamento de uma área: quantas sessões, de quanto em quanto tempo e a meta. */
import { useState } from 'react';
import { useApp } from '@/cliente/app';
import { useDados } from '@/cliente/api';
import { acaoEvolucao } from '@/cliente/evolucao';
import { AREAS, CATEGORIAS, intervaloSugerido, nomeArea, totalSugerido, type Categoria } from '@/lib/evolucao';
import { primeiroNome } from '@/lib/texto';
import type { EvolucaoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';

export function FolhaPlano({ clienteId, id, area: areaInicial }: { clienteId: string; id?: string | null; area?: string | null }) {
  const { fechar, mudar, avisar } = useApp();
  const { dados: evo } = useDados<EvolucaoDTO>(`/api/clientes/${clienteId}/evolucao`);
  const [m, setM] = useState<{ area?: string; categoria?: Categoria; total?: number; intervaloDias?: number; feitasAntes?: number; meta?: string }>({});
  const [apagar, setApagar] = useState(false);
  if (!evo) return <Folha titulo="Plano" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;
  const atual = id ? evo.planos.find(p => p.id === id) ?? null : null;
  const area = m.area ?? atual?.area ?? areaInicial ?? null;
  const categoria: Categoria = m.categoria ?? atual?.categoria ?? 'led';
  const jaFeitas = area ? evo.sessoesPorArea.find(s => s.area === area)?.sessoes ?? 0 : 0;
  const total = m.total ?? atual?.total ?? totalSugerido(categoria);
  const intervalo = m.intervaloDias ?? atual?.intervaloDias ?? (area ? intervaloSugerido(categoria, area) : 30);
  const feitasAntes = m.feitasAntes ?? atual?.feitasAntes ?? jaFeitas;
  const meta = m.meta ?? atual?.meta ?? '';

  const salvar = async (ativo?: boolean) => {
    if (!area) { avisar({ texto: 'Escolha a área.', erro: true }); return; }
    const r = await mudar(() => acaoEvolucao({ acao: 'plano', id: id ?? undefined, clienteId, area, categoria, total, intervaloDias: intervalo, feitasAntes: Math.min(feitasAntes, 60), meta: meta.trim() || null, ativo: ativo ?? atual?.ativo ?? true }));
    if (r) { fechar(); avisar({ texto: ativo === false ? 'Plano encerrado.' : 'Plano salvo.' }); }
  };


  return (
    <Folha titulo={`Plano de ${primeiroNome(evo.nome)}`} onFechar={fechar} classe="folha-form"
      rodape={<button className="btn-primario largo" onClick={() => void salvar()}>Salvar plano</button>}>
      <div className="campo"><span>Tratamento</span>
        <div className="chips-linha">
          {CATEGORIAS.filter(c => c.k !== 'outro').map(c => (
            <button key={c.k} className={`chip pequeno${categoria === c.k ? ' ligado' : ''}`} aria-pressed={categoria === c.k}
              onClick={() => setM({ ...m, categoria: c.k, total: m.total, intervaloDias: area ? intervaloSugerido(c.k, area) : m.intervaloDias })}>{c.nome}</button>
          ))}
        </div>
      </div>
      <div className="campo"><span>Área</span>
        <div className="chips-linha">
          {AREAS.map(a => (
            <button key={a.k} className={`chip pequeno${area === a.k ? ' ligado' : ''}`} aria-pressed={area === a.k}
              onClick={() => setM({ ...m, area: a.k, intervaloDias: m.intervaloDias ?? intervaloSugerido(categoria, a.k) })}>{a.nome}</button>
          ))}
        </div>
      </div>
      <Passo rotulo="Sessões no plano" valor={total} onMudar={n => setM({ ...m, total: n })} min={1} max={60} sufixo={total === 1 ? 'sessão' : 'sessões'} />
      <Passo rotulo="Intervalo" valor={intervalo} onMudar={n => setM({ ...m, intervaloDias: n })} min={7} max={180} passo={7} sufixo="dias" />
      <Passo rotulo="Já feitas antes do plano" valor={feitasAntes} onMudar={n => setM({ ...m, feitasAntes: n })} min={0} max={60} sufixo="" />
      {area && jaFeitas > 0 && !atual && <span className="campo-dica">O app já tem {jaFeitas} {jaFeitas === 1 ? 'sessão registrada' : 'sessões registradas'} de {nomeArea(area).toLowerCase()}.</span>}
      <label className="campo"><span>Meta</span>
        <input value={meta} maxLength={200} onChange={e => setM({ ...m, meta: e.target.value })} placeholder="Ex.: 90% menos pelos até junho" />
      </label>
      {atual && (
        <div className="bloco-secundario">
          {atual.ativo
            ? <button className="btn-secundario" onClick={() => void salvar(false)}>Encerrar plano</button>
            : <button className="btn-secundario" onClick={() => void salvar(true)}>Reabrir plano</button>}
          {apagar ? (
            <div className="linha-botoes">
              <button className="btn-secundario" onClick={() => setApagar(false)}>Voltar</button>
              <button className="btn-perigo" onClick={async () => { if (await mudar(() => acaoEvolucao({ acao: 'apagar_plano', id: atual.id }))) { fechar(); avisar({ texto: 'Plano apagado.' }); } }}>Apagar plano</button>
            </div>
          ) : <button className="link-btn" onClick={() => setApagar(true)}>Apagar plano</button>}
        </div>
      )}
    </Folha>
  );
}

function Passo({ rotulo, valor, onMudar, min, max, passo = 1, sufixo }: { rotulo: string; valor: number; onMudar: (n: number) => void; min: number; max: number; passo?: number; sufixo: string }) {
  return (
    <div className="campo"><span>{rotulo}</span>
      <div className="passo-valor" role="group" aria-label={rotulo}>
        <button className="btn-passo" onClick={() => onMudar(Math.max(min, valor - passo))} aria-label={`Menos em ${rotulo.toLowerCase()}`}>−</button>
        <output className="passo-numero">{valor} {sufixo}</output>
        <button className="btn-passo" onClick={() => onMudar(Math.min(max, valor + passo))} aria-label={`Mais em ${rotulo.toLowerCase()}`}>+</button>
      </div>
    </div>
  );
}
