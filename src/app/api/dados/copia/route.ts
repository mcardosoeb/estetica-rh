import { contexto, rota } from '@/servidor/api';
import { gerarCopia } from '@/servidor/dados';
import { APP } from '@/lib/config';
import { paraLocal } from '@/lib/tempo';

/** Cópia de segurança: o banco inteiro do mundo atual, num arquivo só. */
export async function GET() {
  return rota(async () => {
    const ctx = await contexto();
    const bytes = await gerarCopia(ctx.mundo);
    const nome = `${APP.arquivo}-${ctx.mundo === 'demo' ? 'demonstracao' : 'copia'}-${paraLocal(ctx.agora).data}.db`;
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${nome}"`,
        'Content-Length': String(bytes.length),
        'Cache-Control': 'no-store',
      },
    });
  });
}
