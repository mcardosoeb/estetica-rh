import { randomBytes, randomUUID } from 'node:crypto';

/**
 * Id de 32 caracteres hexadecimais. Hexadecimal cabe no alfabeto que o Google aceita para
 * ids de evento (base32hex: 0-9 e a-v), então o id do atendimento vira o id do evento.
 * Assim, se a gravação no Google for repetida, ele recusa a duplicata em vez de criar outra.
 */
export function novoId(): string {
  return randomUUID().replace(/-/g, '');
}

export function idValido(id: unknown): id is string {
  return typeof id === 'string' && /^[0-9a-f]{32}$/.test(id);
}

export function tokenAleatorio(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}
