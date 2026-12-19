'use client';
/** Clientes: busca rápida, lista em ordem alfabética, nova cliente. */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useDados } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import { dataCurta, paraLocal } from '@/lib/tempo';
import { semAcento } from '@/lib/texto';
import type { ClienteResumoDTO } from '@/lib/tipos';
import { AvisoSemInternet, Carregando, ErroTela } from '@/componentes/Estados';
import { Icone } from '@/componentes/Icone';

export function TelaClientes() {
  const { abrir } = useApp();
  const agora = useAgora(60000);
  const { dados, erro, doCache, quando, recarregar } = useDados<{ clientes: ClienteResumoDTO[] }>('/api/clientes?todas=1');
  const [q, setQ] = useState('');
  const lista = useMemo(() => {
    const t = semAcento(q);
    const todas = dados?.clientes ?? [];
    return t ? todas.filter(c => semAcento(c.nome).includes(t)) : todas;
  }, [dados, q]);
  const agoraIso = new Date(agora).toISOString();

  return (
    <div className="tela-lista">
      <div className="lista-topo">
        <h1 className="tela-titulo">Clientes</h1>
        <button className="btn-secundario" onClick={() => abrir({ tipo: 'nova-cliente' })}><Icone nome="mais" /><span>Nova cliente</span></button>
      </div>
      <label className="busca">
        <span className="busca-ico"><Icone nome="busca" /></span>
        <input type="search" placeholder="Buscar pelo nome" aria-label="Buscar cliente" value={q} onChange={e => setQ(e.target.value)} autoComplete="off" />
      </label>
      {doCache && <AvisoSemInternet quando={quando} />}
      {!dados ? (erro && !doCache ? <ErroTela erro={erro} onTentar={recarregar} /> : <Carregando texto="Carregando clientes…" />) : (
        <>
          <p className="rotulo-lista">{lista.length === dados.clientes.length ? `${lista.length} clientes` : `${lista.length} de ${dados.clientes.length}`}</p>
          {lista.length === 0 && (
            <div className="vazio-lista">
              <p>{q ? `Nenhuma cliente com "${q}".` : 'Nenhuma cliente ainda.'}</p>
              <button className="btn-secundario" onClick={() => abrir({ tipo: 'nova-cliente' })}>Cadastrar {q ? q : 'cliente'}</button>
            </div>
          )}
          <ul className="lista-clientes">
            {lista.map((c, i) => {
              const letra = semAcento(c.nome).charAt(0).toUpperCase();
              const anterior = i > 0 ? semAcento(lista[i - 1].nome).charAt(0).toUpperCase() : null;
              const futuro = c.ultimo && c.ultimo > agoraIso;
              return (
                <li key={c.id}>
                  {!q && letra !== anterior && <p className="letra" aria-hidden="true">{letra}</p>}
                  <Link href={`/clientes/${c.id}`} className="linha-cliente">
                    <span className="escolha-titulo">{c.nome}</span>
                    <span className="escolha-sub">{c.ultimo ? `${futuro ? 'Marcada para' : 'Última vez'} ${dataCurta(paraLocal(Date.parse(c.ultimo)).data)}` : 'Ainda sem atendimento'}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
