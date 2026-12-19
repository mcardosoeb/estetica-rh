import { z } from 'zod';
import { contexto, lerCorpo, rota } from '@/servidor/api';
import { paraLocal } from '@/lib/tempo';
import { esquemaDiaEspecial, zData } from '@/servidor/validacao';

/** Dias com horário diferente (LED Day, folgas, feriados), de hoje em diante. */
export async function GET() {
  return rota(async () => {
    const ctx = await contexto();
    const hoje = paraLocal(ctx.agora).data;
    return { dias: ctx.db.prepare('SELECT * FROM dias_especiais WHERE data >= ? ORDER BY data LIMIT 60').all(hoje) };
  });
}

export async function POST(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const d = await lerCorpo(req, esquemaDiaEspecial);
    ctx.db.prepare(`INSERT INTO dias_especiais (data, folga, abre, fecha, almoco_ini, almoco_fim, rotulo) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(data) DO UPDATE SET folga = excluded.folga, abre = excluded.abre, fecha = excluded.fecha, almoco_ini = excluded.almoco_ini, almoco_fim = excluded.almoco_fim, rotulo = excluded.rotulo`)
      .run(d.data, d.folga ? 1 : 0, d.folga ? null : d.abre ?? null, d.folga ? null : d.fecha ?? null, d.almoco?.[0] ?? null, d.almoco?.[1] ?? null, d.rotulo?.trim() || null);
    return { ok: true };
  }, 201);
}

export async function DELETE(req: Request) {
  return rota(async () => {
    const ctx = await contexto();
    const { data } = await lerCorpo(req, z.object({ data: zData }));
    ctx.db.prepare('DELETE FROM dias_especiais WHERE data = ?').run(data);
    return { ok: true };
  });
}
