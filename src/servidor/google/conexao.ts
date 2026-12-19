/** Conexão de cada mundo com uma conta Google (guardada no sistema.db, com tokens criptografados). */
import type { GoogleEstadoDTO, Mundo } from '@/lib/tipos';
import { googleConfigurado } from '../ambiente';
import { bancoDoSistema, lerConfig, type Banco } from '../banco';
import { pendencias } from './fila';

export interface Conexao {
  mundo: Mundo;
  email: string | null;
  refresh_cifrado: string;
  access_cifrado: string | null;
  access_expira: string | null;
  escopos: string | null;
  calendario_id: string | null;
  calendario_nome: string | null;
  conectado_em: string;
  estado: 'ok' | 'reconectar';
  erro: string | null;
}

export function lerConexao(mundo: Mundo, sis: Banco = bancoDoSistema()): Conexao | null {
  return (sis.prepare('SELECT * FROM conexoes_google WHERE mundo = ?').get(mundo) as Conexao | undefined) ?? null;
}

export function estadoGoogle(mundo: Mundo, db: Banco): GoogleEstadoDTO {
  const c = lerConexao(mundo);
  const p = pendencias(db);
  return {
    configurado: googleConfigurado(),
    conectado: !!c,
    email: c?.email ?? null,
    calendario: c?.calendario_nome ?? null,
    estado: c ? c.estado : null,
    erro: c?.erro ?? null,
    pendentes: p.pendentes,
    comErro: p.comErro,
    ultimaSync: lerConfig(db, 'google_ultima_sync'),
    mudou: lerConfig(db, 'google_mudou'),
    sincronizando: false,
  };
}
