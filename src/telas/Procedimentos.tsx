'use client';
/** Procedimentos e preços: criar, editar e desativar. */
import Link from 'next/link';
import { useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { reais } from '@/lib/dinheiro';
import { minutosTexto } from '@/lib/tempo';
import type { ProcedimentoDTO } from '@/lib/tipos';
import { Carregando, ErroTela } from '@/componentes/Estados';
import { Icone } from '@/componentes/Icone';

export function TelaProcedimentos() {
  const { abrir, estado } = useApp();
  const { dados, erro, recarregar } = useDados<{ procedimentos: ProcedimentoDTO[] }>(estado ? '/api/procedimentos?todos=1' : null);
  const ativos = dados?.procedimentos.filter(p => p.ativo) ?? [];
  const inativos = dados?.procedimentos.filter(p => !p.ativo) ?? [];
  return (
    <div className="tela-lista">
      <Link href="/ajustes" className="link-voltar"><Icone nome="voltar" /><span>Ajustes</span></Link>
      <div className="lista-topo">
        <h1 className="tela-titulo">Procedimentos e preços</h1>
        <button className="btn-secundario" onClick={() => abrir({ tipo: 'procedimento', id: null })}><Icone nome="mais" /><span>Novo</span></button>
      </div>
      <p className="secao-texto">O tempo médio é o ponto de partida da marcação. A ordem segue os mais usados nos últimos 90 dias.</p>
      {!dados ? (erro ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando texto="Carregando…" />) : (
        <>
          {ativos.length === 0 && (
            <div className="vazio-lista">
              <p>Nenhum procedimento ainda. Cadastre o primeiro para começar a marcar.</p>
              <button className="btn-primario" onClick={() => abrir({ tipo: 'procedimento', id: null })}>Cadastrar procedimento</button>
            </div>
          )}
          <ul className="lista-simples">
            {ativos.map(p => <LinhaProc key={p.id} p={p} onAbrir={() => abrir({ tipo: 'procedimento', id: p.id })} />)}
          </ul>
          {inativos.length > 0 && (
            <>
              <h2 className="secao-titulo">Desativados</h2>
              <ul className="lista-simples inativos">
                {inativos.map(p => <LinhaProc key={p.id} p={p} onAbrir={() => abrir({ tipo: 'procedimento', id: p.id })} />)}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

function LinhaProc({ p, onAbrir }: { p: ProcedimentoDTO; onAbrir: () => void }) {
  return (
    <li>
      <button className="linha-simples botao" onClick={onAbrir}>
        <span className="escolha-texto">
          <span className="escolha-titulo">{p.nome}</span>
          <span className="escolha-sub">{minutosTexto(p.tempoMedio)}{p.usos ? `, ${p.usos} nos últimos 90 dias` : ''}</span>
        </span>
        <span className="escolha-lado">{reais(p.preco)}</span>
      </button>
    </li>
  );
}
