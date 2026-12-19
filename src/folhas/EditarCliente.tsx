'use client';
/** Nova cliente ou edição: nome, telefone (opcional) e uma nota curta. Sem campos de saúde. */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { pedir, useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { novoIdLocal } from '@/cliente/rascunho';
import { capitalizarNome, formatarTelefone } from '@/lib/texto';
import type { ClienteDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';

export function FolhaEditarCliente({ id }: { id: string | null }) {
  const { fechar, mudar, avisar } = useApp();
  const router = useRouter();
  const { dados: atual } = useDados<ClienteDTO>(id ? `/api/clientes/${id}` : null);
  const [nome, setNome] = useState<string | null>(null);
  const [tel, setTel] = useState<string | null>(null);
  const [obs, setObs] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  if (id && !atual) return <Folha titulo="Cliente" onFechar={fechar}><p className="folha-nota">Carregando…</p></Folha>;

  const vNome = nome ?? atual?.nome ?? '';
  const vTel = tel ?? atual?.telefone ?? '';
  const vObs = obs ?? atual?.observacao ?? '';

  const salvar = async () => {
    const n = id ? vNome.trim() : capitalizarNome(vNome);
    if (!n) return setErro('Escreva o nome da cliente.');
    setErro(null);
    const telefone = vTel.trim() ? formatarTelefone(vTel) : null;
    if (id) {
      const r = await mudar(() => pedir(`/api/clientes/${id}`, { metodo: 'PATCH', corpo: { nome: n, telefone, observacao: vObs.trim() || null } }));
      if (r) { fechar(); avisar({ texto: 'Cliente salva.' }); }
    } else {
      const novo = novoIdLocal();
      const r = await mudar(() => pedir<{ id: string }>('/api/clientes', { metodo: 'POST', corpo: { id: novo, nome: n, telefone } }));
      if (r) { fechar(); avisar({ texto: `${n} cadastrada.` }); router.push(`/clientes/${r.id}`); }
    }
  };

  return (
    <Folha titulo={id ? 'Editar cliente' : 'Nova cliente'} onFechar={fechar} classe="folha-form"
      rodape={<button className="btn-primario largo" onClick={() => void salvar()}>Salvar</button>}>
      <label className="campo">
        <span>Nome</span>
        <input value={vNome} maxLength={80} onChange={e => setNome(e.target.value)} autoComplete="off" autoCapitalize="words" />
      </label>
      <label className="campo">
        <span>Telefone (opcional)</span>
        <input value={vTel} maxLength={30} inputMode="tel" type="tel" onChange={e => setTel(e.target.value)} placeholder="(44) 90000-0000" autoComplete="off" />
      </label>
      {id && (
        <label className="campo">
          <span>Nota (opcional)</span>
          <textarea value={vObs} maxLength={300} rows={3} onChange={e => setObs(e.target.value)} placeholder="Ex.: prefere horário depois do almoço" />
          <span className="campo-dica">Uma nota curta de agenda. Não é ficha de saúde.</span>
        </label>
      )}
      {erro && <p className="conflito" role="alert">{erro}</p>}
    </Folha>
  );
}
