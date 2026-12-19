/**
 * "Agora" de cada mundo e ciclo de vida da demonstração.
 * - real: o relógio de verdade.
 * - demo: o relógio de verdade + um deslocamento guardado no próprio demo.db (quando o horário
 *   real não permite montar um dia completo, a demonstração usa um horário simulado).
 * A demonstração é refeita quando muda o dia (datas sempre relativas a hoje) e pelo botão
 * "Reiniciar demonstração". Refazer apaga só o demo.db: nunca o banco real nem eventos do Google.
 */
import fs from 'node:fs';
import path from 'node:path';
import { paraLocal } from '@/lib/tempo';
import { arquivoDoMundo, bancoDoMundo, fecharMundo, lerConfig, type Banco, type Mundo } from './banco';
import { gerarDemo, type TipoDemo } from './demo/gerador';
import { registrar } from './log';

export function agoraReal(): number {
  return Date.now();
}

export function agoraDoMundo(db: Banco, mundo: Mundo, agoraRealMs = agoraReal()): number {
  if (mundo === 'real') return agoraRealMs;
  return agoraRealMs + (Number(lerConfig(db, 'relogio_offset_ms')) || 0);
}

export function demoSimulada(db: Banco): boolean {
  return lerConfig(db, 'demo_simulada') === '1';
}

export function tipoDemo(db: Banco): TipoDemo {
  return lerConfig(db, 'demo_tipo') === 'led' ? 'led' : 'comum';
}

/** Abre a demonstração. Se ainda não existe ou foi gerada em outro dia, gera de novo. */
export function abrirDemo(agoraRealMs = agoraReal()): Banco {
  const db = bancoDoMundo('demo');
  const gerada = lerConfig(db, 'gerado_data_real');
  if (gerada === paraLocal(agoraRealMs).data) return db;
  return recriarDemo(gerada ? tipoDemo(db) : 'comum', agoraRealMs);
}

/** Apaga o demo.db e gera tudo de novo. A conexão de teste com o Google (no sistema.db) continua. */
export function recriarDemo(tipo: TipoDemo, agoraRealMs = agoraReal()): Banco {
  const arquivo = arquivoDoMundo('demo');
  if (path.basename(arquivo) !== 'demo.db') throw new Error('recriarDemo só pode apagar o banco da demonstração');
  fecharMundo('demo');
  for (const f of [arquivo, `${arquivo}-wal`, `${arquivo}-shm`]) fs.rmSync(f, { force: true });
  const db = bancoDoMundo('demo');
  const r = gerarDemo(db, agoraRealMs, tipo);
  registrar('demo:gerada', { tipo, simulada: r.simulada });
  return db;
}
