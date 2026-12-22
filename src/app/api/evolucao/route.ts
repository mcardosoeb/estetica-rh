import { contexto, lerCorpo, rota } from '@/servidor/api';
import {
  apagarAvaliacao, apagarFoto, apagarPlano, assinarTermo, conferirFicha, criarConvite, gravarChecagem, marcarPosPerguntado,
  mudarAreaFoto, revogarTermo, salvarAvaliacao, salvarFicha, salvarPlano, salvarRegistros,
} from '@/servidor/evolucao';
import { registrar } from '@/servidor/log';
import { esquemaEvolucao } from '@/servidor/validacao';

/** Mudanças da evolução da cliente (uma ação por pedido). */
export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const e = await lerCorpo(req, esquemaEvolucao);
    const { db, agora } = ctx;
    let extra: Record<string, unknown> = {};
    switch (e.acao) {
      case 'ficha': salvarFicha(db, e.clienteId, e.ficha, 'app', agora); break;
      case 'conferir_ficha': conferirFicha(db, e.clienteId); break;
      case 'convite': extra = { token: criarConvite(db, e.clienteId, agora), mundo: ctx.mundo }; break;
      case 'checagem': gravarChecagem(db, e.atendimentoId, e.mudou, e.texto ?? null, agora); break;
      case 'registros': salvarRegistros(db, e.atendimentoId, e.itens, agora); break;
      case 'plano': extra = { id: salvarPlano(db, e, agora) }; break;
      case 'apagar_plano': apagarPlano(db, e.id); break;
      case 'avaliacao': extra = { id: salvarAvaliacao(db, e, agora) }; break;
      case 'apagar_avaliacao': apagarAvaliacao(db, e.id); break;
      case 'termo': extra = { id: assinarTermo(db, { clienteId: e.clienteId, modelo: e.modelo, assinatura: Buffer.from(e.assinatura, 'base64') }, agora) }; break;
      case 'revogar_termo': revogarTermo(db, e.id, agora); break;
      case 'pos_perguntado': marcarPosPerguntado(db, e.atendimentoId); break;
      case 'area_foto': mudarAreaFoto(db, e.id, e.area); break;
      case 'apagar_foto': apagarFoto(db, e.id); break;
    }
    registrar('evolucao', { acao: e.acao, mundo: ctx.mundo });
    return { ok: true, ...extra };
  });
}
