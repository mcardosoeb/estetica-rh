'use client';
/** Ficha de saúde no app: preencher ou atualizar. Também manda o link para a própria cliente preencher. */
import { useState } from 'react';
import { useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { acaoEvolucao } from '@/cliente/evolucao';
import { primeiroNome } from '@/lib/texto';
import type { EvolucaoDTO } from '@/lib/tipos';
import type { Ficha } from '@/lib/evolucao';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';
import { FICHA_VAZIA, FormFicha, fichaCompleta } from '@/componentes/FormFicha';
import { EnviarFicha } from '@/telas/evolucao/EnviarFicha';
import type { Folha as TipoFolha } from '@/cliente/app';

export function FolhaFicha({ clienteId, voltar }: { clienteId: string; voltar?: TipoFolha }) {
  const { fechar, abrir, mudar, avisar } = useApp();
  const { dados } = useDados<EvolucaoDTO>(`/api/clientes/${clienteId}/evolucao`);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [conferir, setConferir] = useState(false);
  const sair = voltar ? () => abrir(voltar) : fechar;
  if (!dados) return <Folha titulo="Ficha de saúde" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;

  const atual: Ficha = ficha ?? (dados.ficha ? { respostas: dados.ficha.respostas, fototipo: dados.ficha.fototipo, tipoPele: dados.ficha.tipoPele, peloCor: dados.ficha.peloCor, peloEspessura: dados.ficha.peloEspessura } : FICHA_VAZIA);
  const nome = primeiroNome(dados.nome);

  const salvar = async () => {
    if (!fichaCompleta(atual)) { setConferir(true); return; }
    const r = await mudar(() => acaoEvolucao({ acao: 'ficha', clienteId, ficha: atual }));
    if (r) { sair(); avisar({ texto: `Ficha de ${nome} salva.` }); }
  };

  return (
    <Folha titulo={`Ficha de ${nome}`} onFechar={fechar} onVoltar={voltar ? sair : null} classe="folha-form folha-ficha"
      rodape={<button className="btn-primario largo" onClick={() => void salvar()}>Salvar ficha</button>}>
      {!dados.ficha && <EnviarFicha clienteId={clienteId} nome={nome} telefone={dados.telefone} compacto />}
      <FormFicha ficha={atual} onMudar={setFicha} conferir={conferir} />
    </Folha>
  );
}
