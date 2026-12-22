'use client';
/** Criar ou editar um procedimento: nome, valor cobrado e tempo médio. */
import { useState } from 'react';
import { pedir, useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { centavosDeTexto, reais } from '@/lib/dinheiro';
import type { ProcedimentoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { CATEGORIAS, categoriaPeloNome, CUIDADOS_PADRAO, type Categoria } from '@/lib/evolucao';

export function FolhaProcedimento({ id }: { id: string | null }) {
  const { fechar, mudar, avisar } = useApp();
  const { dados } = useDados<{ procedimentos: ProcedimentoDTO[] }>('/api/procedimentos?todos=1');
  const atual = id ? dados?.procedimentos.find(p => p.id === id) ?? null : null;
  const [nome, setNome] = useState<string | null>(null);
  const [preco, setPreco] = useState<string | null>(null);
  const [tempo, setTempo] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [categoria, setCategoria] = useState<Categoria | null>(null);
  const [cuidados, setCuidados] = useState<string | null>(null);
  const [verCuidados, setVerCuidados] = useState(false);
  if (id && !atual) return <Folha titulo="Procedimento" onFechar={fechar}><p className="folha-nota">Carregando…</p></Folha>;

  const vNome = nome ?? atual?.nome ?? '';
  const vPreco = preco ?? (atual ? String(atual.preco / 100).replace('.', ',') : '');
  const vTempo = tempo ?? atual?.tempoMedio ?? 30;
  const centavos = centavosDeTexto(vPreco);
  const vCategoria: Categoria = categoria ?? atual?.categoria ?? (vNome ? categoriaPeloNome(vNome) : 'outro');
  const vCuidados = cuidados ?? atual?.cuidados ?? '';

  const salvar = async (ativo?: boolean) => {
    if (!vNome.trim()) return setErro('Escreva o nome do procedimento.');
    if (centavos == null) return setErro('Confira o valor (ex.: 180 ou 180,50).');
    setErro(null);
    const corpo = { nome: vNome.trim(), preco: centavos, tempoMedio: vTempo, ativo: ativo ?? atual?.ativo ?? true, categoria: vCategoria, cuidados: vCuidados.trim() || null };
    const r = await mudar(() => (id ? pedir(`/api/procedimentos/${id}`, { metodo: 'PATCH', corpo }) : pedir('/api/procedimentos', { metodo: 'POST', corpo })), {
      tratar: e => { if (e.codigo === 'repetido' || e.codigo === 'nome' || e.codigo === 'tempo' || e.codigo === 'preco') { setErro(e.message); return true; } return false; },
    });
    if (!r) return;
    fechar();
    avisar({ texto: ativo === false ? `${vNome.trim()} desativado. Não aparece mais na marcação.` : ativo === true && atual && !atual.ativo ? `${vNome.trim()} voltou para a marcação.` : `${vNome.trim()} salvo.` });
  };

  return (
    <Folha titulo={id ? 'Editar procedimento' : 'Novo procedimento'} onFechar={fechar} classe="folha-form"
      rodape={<button className="btn-primario largo" onClick={() => void salvar()}>Salvar</button>}>
      <label className="campo">
        <span>Nome</span>
        <input value={vNome} maxLength={60} onChange={e => setNome(e.target.value)} placeholder="Ex.: LED buço" autoComplete="off" />
      </label>
      <label className="campo">
        <span>Valor cobrado</span>
        <span className="campo-prefixo"><span aria-hidden="true">R$</span>
          <input value={vPreco} inputMode="decimal" onChange={e => setPreco(e.target.value)} placeholder="0,00" aria-label="Valor em reais" />
        </span>
        {centavos != null && vPreco && <span className="campo-dica">{reais(centavos)}</span>}
      </label>
      <div className="campo">
        <span id="tempo-medio">Tempo médio</span>
        <div className="passo-valor" role="group" aria-labelledby="tempo-medio">
          <button className="btn-passo" onClick={() => setTempo(Math.max(5, vTempo - 5))} aria-label="Menos 5 minutos">−</button>
          <output className="passo-numero">{vTempo} min</output>
          <button className="btn-passo" onClick={() => setTempo(Math.min(600, vTempo + 5))} aria-label="Mais 5 minutos">+</button>
        </div>
        <span className="campo-dica">É o ponto de partida. Com o tempo, o app aprende quanto cada cliente costuma levar.</span>
      </div>
      <div className="campo">
        <span id="tipo-proc">Tipo</span>
        <div className="chips-linha" role="radiogroup" aria-labelledby="tipo-proc">
          {CATEGORIAS.map(c => (
            <button key={c.k} role="radio" aria-checked={vCategoria === c.k} className={`chip pequeno${vCategoria === c.k ? ' ligado' : ''}`} onClick={() => setCategoria(c.k)}>{c.nome}</button>
          ))}
        </div>
        <span className="campo-dica">Define os alertas da ficha de saúde, o termo e os cuidados depois da sessão.</span>
      </div>
      <div className="campo">
        <span>Cuidados depois da sessão</span>
        {verCuidados || vCuidados ? (
          <textarea rows={7} maxLength={1500} value={vCuidados || (cuidados === null ? CUIDADOS_PADRAO[vCategoria] : '')} onChange={e => setCuidados(e.target.value)} aria-label="Cuidados depois da sessão" />
        ) : (
          <>
            <p className="cuidados-previa">{CUIDADOS_PADRAO[vCategoria]}</p>
            <button className="link-btn pequeno" onClick={() => { setCuidados(CUIDADOS_PADRAO[vCategoria]); setVerCuidados(true); }}>Escrever os meus cuidados</button>
          </>
        )}
        <span className="campo-dica">Vai pronto na mensagem do WhatsApp ao finalizar.</span>
      </div>
      {erro && <p className="conflito" role="alert">{erro}</p>}
      {atual && (
        <div className="bloco-secundario">
          {atual.usos > 0 && <p className="folha-nota">Usado {atual.usos} {atual.usos === 1 ? 'vez' : 'vezes'} nos últimos 90 dias.</p>}
          {atual.ativo
            ? <button className="btn-secundario" onClick={() => void salvar(false)}>Desativar</button>
            : <button className="btn-secundario" onClick={() => void salvar(true)}>Voltar a usar</button>}
          <p className="folha-nota">Desativar tira da marcação, mas mantém o histórico.</p>
        </div>
      )}
    </Folha>
  );
}
