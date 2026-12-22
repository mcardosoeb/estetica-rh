'use client';
/** Notas da pele: de 0 (nada) a 5 (muito) em cada item. Viram o gráfico de evolução. */
import { useState } from 'react';
import { useAgora, useApp } from '@/cliente/app';
import { useDados } from '@/cliente/api';
import { acaoEvolucao } from '@/cliente/evolucao';
import { CRITERIOS_PELE, ROTULO_NOTA, type NotasPele } from '@/lib/evolucao';
import { dataCurta, paraLocal } from '@/lib/tempo';
import { primeiroNome } from '@/lib/texto';
import type { EvolucaoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';

export function FolhaAvaliacao({ clienteId, id }: { clienteId: string; id?: string | null }) {
  const { fechar, mudar, avisar } = useApp();
  const agora = useAgora();
  const { dados: evo } = useDados<EvolucaoDTO>(`/api/clientes/${clienteId}/evolucao`);
  const [notas, setNotas] = useState<NotasPele | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [apagar, setApagar] = useState(false);
  if (!evo) return <Folha titulo="Notas da pele" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;
  const atual = id ? evo.avaliacoes.find(a => a.id === id) ?? null : null;
  const anterior = evo.avaliacoes.find(a => a.id !== id) ?? null;
  const vNotas = notas ?? atual?.notas ?? {};
  const vNota = nota ?? atual?.nota ?? '';
  const data = atual?.data ?? paraLocal(agora).data;

  const salvar = async () => {
    if (!Object.keys(vNotas).length) { avisar({ texto: 'Dê nota para pelo menos um item.', erro: true }); return; }
    const r = await mudar(() => acaoEvolucao({ acao: 'avaliacao', id: id ?? undefined, clienteId, data, notas: vNotas, nota: vNota.trim() || null }));
    if (r) { fechar(); avisar({ texto: 'Notas da pele salvas.' }); }
  };

  return (
    <Folha titulo={`Pele de ${primeiroNome(evo.nome)}`} onFechar={fechar} classe="folha-form folha-avaliacao"
      rodape={<button className="btn-primario largo" onClick={() => void salvar()}>Salvar notas</button>}>
      <p className="folha-lead">{dataCurta(data)}. De 0 (nada) a 5 (muito). Pule o que não se aplica.</p>
      <ul className="notas-pele">
        {CRITERIOS_PELE.map(c => {
          const v = vNotas[c.k];
          const antes = anterior?.notas[c.k];
          return (
            <li key={c.k}>
              <div className="nota-cab">
                <span className="nota-nome" id={`n-${c.k}`}>{c.nome}</span>
                <span className="nota-valor">{v != null ? ROTULO_NOTA[v] : ''}{antes != null ? <span className="nota-antes"> (antes: {antes})</span> : null}</span>
              </div>
              <div className="nota-escala" role="radiogroup" aria-labelledby={`n-${c.k}`}>
                {[0, 1, 2, 3, 4, 5].map(n => (
                  <button key={n} role="radio" aria-checked={v === n} aria-label={`${n}, ${ROTULO_NOTA[n]}`} className={`nota-n${v === n ? ' ligado' : ''}${antes === n ? ' antes' : ''}`}
                    onClick={() => { const novo = { ...vNotas }; if (v === n) delete novo[c.k]; else novo[c.k] = n; setNotas(novo); }}>{n}</button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <label className="campo"><span>Observação</span>
        <textarea rows={2} maxLength={300} value={vNota} onChange={e => setNota(e.target.value)} placeholder="Ex.: manchas mais claras na bochecha esquerda" />
      </label>
      {atual && (apagar ? (
        <div className="linha-botoes">
          <button className="btn-secundario" onClick={() => setApagar(false)}>Voltar</button>
          <button className="btn-perigo" onClick={async () => { if (await mudar(() => acaoEvolucao({ acao: 'apagar_avaliacao', id: atual.id }))) { fechar(); avisar({ texto: 'Notas apagadas.' }); } }}>Apagar estas notas</button>
        </div>
      ) : <button className="link-btn" onClick={() => setApagar(true)}>Apagar estas notas</button>)}
    </Folha>
  );
}
