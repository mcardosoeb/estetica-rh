'use client';
import { useApp } from '@/cliente/app';
import { FolhaCompromisso } from '@/folhas/Compromisso';
import { FolhaDetalhe } from '@/folhas/Detalhe';
import { FolhaEditarCliente } from '@/folhas/EditarCliente';
import { FolhaFinalizar } from '@/folhas/Finalizar';
import { FluxoMarcar } from '@/folhas/Marcar';
import { FolhaPendentes } from '@/folhas/Pendentes';
import { FolhaProcedimento } from '@/folhas/Procedimento';
import { FolhaAvaliacao } from '@/folhas/Avaliacao';
import { FolhaCamera } from '@/folhas/Camera';
import { FolhaComparar } from '@/folhas/Comparar';
import { FolhaFicha } from '@/folhas/Ficha';
import { FolhaFoto } from '@/folhas/Foto';
import { FolhaPlano } from '@/folhas/Plano';
import { FolhaSessao } from '@/folhas/Sessao';
import { FolhaTermo, FolhaVerTermo } from '@/folhas/Termo';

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
    case 'ficha': return <FolhaFicha key={folha.clienteId} clienteId={folha.clienteId} voltar={folha.voltar} />;
    case 'sessao': return <FolhaSessao key={folha.atendimentoId} atendimentoId={folha.atendimentoId} />;
    case 'camera': return <FolhaCamera key={`${folha.clienteId}${folha.area ?? ''}`} clienteId={folha.clienteId} atendimentoId={folha.atendimentoId} area={folha.area} voltar={folha.voltar} />;
    case 'foto': return <FolhaFoto key={folha.fotoId} clienteId={folha.clienteId} fotoId={folha.fotoId} />;
    case 'comparar': return <FolhaComparar key={folha.clienteId} clienteId={folha.clienteId} area={folha.area} />;
    case 'avaliacao': return <FolhaAvaliacao key={folha.id ?? 'nova'} clienteId={folha.clienteId} id={folha.id} />;
    case 'plano': return <FolhaPlano key={folha.id ?? 'novo'} clienteId={folha.clienteId} id={folha.id} area={folha.area} />;
    case 'termo': return <FolhaTermo key={folha.modelo ?? 'escolher'} clienteId={folha.clienteId} modelo={folha.modelo} voltar={folha.voltar} />;
    case 'ver-termo': return <FolhaVerTermo key={folha.id} id={folha.id} />;
  }
}
