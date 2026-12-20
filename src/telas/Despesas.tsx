'use client';
/** Despesas do período: lançar, corrigir e apagar. Com despesas lançadas, os Resultados mostram o lucro. */
import { useId, useState } from 'react';
import { pedir } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { centavosDeTexto, reais } from '@/lib/dinheiro';
import { dataCurta, dataValida, type DataLocal } from '@/lib/tempo';
import type { DespesaDTO } from '@/lib/tipos';

interface Rascunho {
  data: string;
  descricao: string;
  valor: string;
}

const paraTexto = (centavos: number) => reais(centavos).replace(/^R\$\s/, '');

function lerRascunho(r: Rascunho): { ok: true; corpo: { data: string; descricao: string; valor: number } } | { ok: false; erro: string } {
  if (!dataValida(r.data)) return { ok: false, erro: 'Confira a data.' };
  if (!r.descricao.trim()) return { ok: false, erro: 'Escreva o que foi a despesa.' };
  const valor = centavosDeTexto(r.valor);
  if (valor == null || valor <= 0) return { ok: false, erro: 'Escreva o valor, por exemplo 950 ou 89,90.' };
  return { ok: true, corpo: { data: r.data, descricao: r.descricao.trim(), valor } };
}

function CamposDespesa({ r, setR, sugestoes, idLista }: { r: Rascunho; setR: (r: Rascunho) => void; sugestoes: string[]; idLista: string }) {
  return (
    <>
      <label className="campo despesa-data">
        <span>Data</span>
        <input type="date" value={r.data} onChange={e => setR({ ...r, data: e.target.value })} required />
      </label>
      <label className="campo despesa-desc">
        <span>Descrição</span>
        <input type="text" value={r.descricao} maxLength={80} list={idLista} placeholder="Aluguel da sala"
          onChange={e => setR({ ...r, descricao: e.target.value })} required />
        <datalist id={idLista}>{sugestoes.map(s => <option key={s} value={s} />)}</datalist>
      </label>
      <label className="campo despesa-valor">
        <span>Valor</span>
        <span className="campo-prefixo">R$<input type="text" inputMode="decimal" value={r.valor} placeholder="0,00"
          onChange={e => setR({ ...r, valor: e.target.value })} required /></span>
      </label>
    </>
  );
}

export function SecaoDespesas({ despesas, total, sugestoes, padraoData, rotuloPeriodo }: {
  despesas: DespesaDTO[];
  total: number;
  sugestoes: string[];
  padraoData: DataLocal;
  rotuloPeriodo: string;
}) {
  const { mudar, avisar } = useApp();
  const idLista = useId();
  const [novo, setNovo] = useState<Rascunho>({ data: '', descricao: '', valor: '' });
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [editando, setEditando] = useState<{ id: string; r: Rascunho; erro: string | null } | null>(null);
  const [apagando, setApagando] = useState<string | null>(null);

  const rascunhoNovo = { ...novo, data: novo.data || padraoData };

  const lancar = async (e: React.FormEvent) => {
    e.preventDefault();
    const lido = lerRascunho(rascunhoNovo);
    if (!lido.ok) return setErro(lido.erro);
    setErro(null);
    setEnviando(true);
    const r = await mudar(() => pedir('/api/despesas', { metodo: 'POST', corpo: lido.corpo }));
    setEnviando(false);
    if (r) {
      setNovo({ data: rascunhoNovo.data, descricao: '', valor: '' });
      avisar({ texto: `Despesa lançada: ${lido.corpo.descricao}, ${reais(lido.corpo.valor)}.` });
    }
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    const lido = lerRascunho(editando.r);
    if (!lido.ok) return setEditando({ ...editando, erro: lido.erro });
    const r = await mudar(() => pedir(`/api/despesas/${editando.id}`, { metodo: 'PATCH', corpo: lido.corpo }));
    if (r) setEditando(null);
  };

  const apagar = async (d: DespesaDTO) => {
    const r = await mudar(() => pedir(`/api/despesas/${d.id}`, { metodo: 'DELETE', corpo: {} }));
    setApagando(null);
    if (r) avisar({ texto: `Despesa apagada: ${d.descricao}.` });
  };

  return (
    <section className="despesas" id="despesas" aria-labelledby="despesas-titulo">
      <div className="despesas-cab">
        <h2 className="figura-titulo" id="despesas-titulo">Despesas de {rotuloPeriodo}</h2>
        {despesas.length > 0 && <p className="despesas-total">Total: <strong>{reais(total)}</strong></p>}
      </div>
      <p className="figura-sub">Aluguel, produtos, energia e o que mais sair do caixa. Com elas, o lucro aparece lá em cima.</p>

      <form className="despesa-form" onSubmit={lancar} noValidate>
        <CamposDespesa r={rascunhoNovo} setR={setNovo} sugestoes={sugestoes} idLista={idLista} />
        <button type="submit" className="btn-primario pequeno" disabled={enviando}>Lançar</button>
        {erro && <p className="erro-texto despesa-erro" role="alert">{erro}</p>}
      </form>

      {despesas.length === 0 ? (
        <p className="secao-vazia">Nenhuma despesa lançada neste período.</p>
      ) : (
        <ul className="despesa-lista">
          {despesas.map(d => editando?.id === d.id ? (
            <li key={d.id} className="despesa-item editando">
              <form className="despesa-form" onSubmit={salvar} noValidate aria-label={`Corrigir ${d.descricao}`}>
                <CamposDespesa r={editando.r} setR={r => setEditando({ ...editando, r })} sugestoes={sugestoes} idLista={idLista} />
                <span className="despesa-botoes">
                  <button type="submit" className="btn-primario pequeno">Salvar</button>
                  <button type="button" className="btn-secundario" onClick={() => setEditando(null)}>Cancelar</button>
                </span>
                {editando.erro && <p className="erro-texto despesa-erro" role="alert">{editando.erro}</p>}
              </form>
            </li>
          ) : (
            <li key={d.id} className="despesa-item">
              <span className="despesa-quando">{dataCurta(d.data)}</span>
              <span className="despesa-nome">{d.descricao}</span>
              <span className="despesa-quanto">{reais(d.valor)}</span>
              {apagando === d.id ? (
                <span className="despesa-botoes" role="group" aria-label={`Apagar ${d.descricao}?`}>
                  <button className="btn-secundario perigo" onClick={() => apagar(d)}>Apagar</button>
                  <button className="btn-secundario" onClick={() => setApagando(null)}>Não</button>
                </span>
              ) : (
                <span className="despesa-botoes">
                  <button className="btn-texto" onClick={() => { setApagando(null); setEditando({ id: d.id, r: { data: d.data, descricao: d.descricao, valor: paraTexto(d.valor) }, erro: null }); }}
                    aria-label={`Corrigir ${d.descricao}`}>Corrigir</button>
                  <button className="btn-texto" onClick={() => { setEditando(null); setApagando(d.id); }} aria-label={`Apagar ${d.descricao}`}>Apagar</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
