import { contexto, rota } from '@/servidor/api';
import { planilha, type TipoPlanilha } from '@/servidor/dados';
import { ErroAgenda } from '@/servidor/acoes';
import { parametros } from '@/servidor/parametros';
import { APP } from '@/lib/config';
import { paraLocal } from '@/lib/tempo';

const TIPOS: TipoPlanilha[] = ['atendimentos', 'clientes', 'despesas'];

/** Planilha (CSV) para abrir no Excel ou no Google Planilhas: ?tipo=atendimentos|clientes|despesas */
export async function GET(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const tipo = TIPOS.find(t => t === parametros(req).texto('tipo', 20));
    if (!tipo) throw new ErroAgenda('entrada', 'Escolha o que exportar.');
    const nome = `${APP.arquivo}-${ctx.mundo === 'demo' ? 'demonstracao-' : ''}${tipo}-${paraLocal(ctx.agora).data}.csv`;
    return new Response(planilha(ctx.db, tipo), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${nome}"`,
        'Cache-Control': 'no-store',
      },
    });
  });
}
