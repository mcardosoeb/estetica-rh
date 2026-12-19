/**
 * Criptografia dos tokens do Google no servidor (AES-256-GCM) e hash dos tokens de sessão.
 * A chave vem só da variável de ambiente CHAVE_CRIPTOGRAFIA (32 bytes em base64).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ambiente } from './ambiente';

function chave(): Buffer {
  const k = Buffer.from(ambiente.chaveCriptografia, 'base64');
  if (k.length !== 32) throw new Error('CHAVE_CRIPTOGRAFIA ausente ou inválida (precisa de 32 bytes em base64)');
  return k;
}

export function chaveConfigurada(): boolean {
  try {
    chave();
    return true;
  } catch {
    return false;
  }
}

export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave(), iv);
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), dados.toString('base64url')].join('.');
}

export function decifrar(cifrado: string): string {
  const [versao, iv, tag, dados] = cifrado.split('.');
  if (versao !== 'v1' || !iv || !tag || !dados) throw new Error('formato cifrado desconhecido');
  const d = createDecipheriv('aes-256-gcm', chave(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(dados, 'base64url')), d.final()]).toString('utf8');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
