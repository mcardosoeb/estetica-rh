/**
 * Registro mínimo. Regra: nunca registrar nome, telefone, observação ou título de evento.
 * Só ids, contagens, códigos de status e tempos.
 */
type Dados = Record<string, string | number | boolean | null | undefined>;

export function registrar(evento: string, dados: Dados = {}): void {
  const partes = Object.entries(dados)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${String(v)}`);
  console.log(`[agenda] ${evento}${partes.length ? ' ' + partes.join(' ') : ''}`);
}

export function registrarErro(evento: string, erro: unknown, dados: Dados = {}): void {
  const tipo = erro instanceof Error ? erro.name : typeof erro;
  const codigo = (erro as { status?: number; code?: string })?.status ?? (erro as { code?: string })?.code;
  registrar(`${evento}:erro`, { ...dados, tipo, codigo: codigo as string | number | undefined });
}
