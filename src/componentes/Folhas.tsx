'use client';
import { useApp } from '@/cliente/app';
import { FolhaCompromisso } from '@/folhas/Compromisso';
import { FolhaDetalhe } from '@/folhas/Detalhe';
import { FolhaEditarCliente } from '@/folhas/EditarCliente';
import { FolhaFinalizar } from '@/folhas/Finalizar';
import { FluxoMarcar } from '@/folhas/Marcar';
import { FolhaPendentes } from '@/folhas/Pendentes';
import { FolhaProcedimento } from '@/folhas/Procedimento';

/** Qual folha está aberta. */
export function Folhas() {
  const { folha } = useApp();
  if (!folha) return null;
  switch (folha.tipo) {
    case 'detalhe': return <FolhaDetalhe key={folha.id} id={folha.id} />;
    case 'finalizar': return <FolhaFinalizar key={folha.id} id={folha.id} iniciarDepois={folha.iniciarDepois ?? null} />;
    case 'compromisso': return <FolhaCompromisso compromisso={folha.compromisso} data={folha.data} />;
    case 'marcar': return <FluxoMarcar />;
    case 'procedimento': return <FolhaProcedimento id={folha.id} />;
    case 'editar-cliente': return <FolhaEditarCliente id={folha.id} />;
    case 'nova-cliente': return <FolhaEditarCliente id={null} />;
    case 'pendentes': return <FolhaPendentes />;
  }
}
