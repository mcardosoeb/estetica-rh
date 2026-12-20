/** Pequenas regras de texto em português usadas em várias telas. */

export function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

/** "Patrícia Andrade" -> "Patrícia A." */
export function nomeCurto(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  if (partes.length < 2) return partes[0] ?? nome;
  return `${partes[0]} ${partes[partes.length - 1][0]}.`;
}

/** ["9h", "14h", "15h30"] -> "9h, 14h ou 15h30" */
export function listaOu(itens: string[]): string {
  return juntar(itens, 'ou');
}

/** ["Ana", "Luana"] -> "Ana e Luana" */
export function listaE(itens: string[]): string {
  return juntar(itens, 'e');
}

function juntar(itens: string[], conector: string): string {
  if (itens.length <= 1) return itens[0] ?? '';
  return `${itens.slice(0, -1).join(', ')} ${conector} ${itens[itens.length - 1]}`;
}

export function plural(n: number, um: string, varios: string): string {
  return n === 1 ? um : varios;
}

/** Nome digitado com espaços e capitalização arrumados, sem mudar o que ela escreveu. */
export function limparNome(nome: string): string {
  return nome.replace(/\s+/g, ' ').trim();
}

/** Mantém só dígitos e formata como telefone brasileiro quando possível. */
/**
 * Link direto para a conversa no WhatsApp (wa.me). Número brasileiro com DDD (10 ou 11 dígitos) ganha o 55;
 * com 55 na frente (12 ou 13 dígitos) fica como está. Sem número que dê para usar: null.
 */
/** Link wa.me para a conversa; com `texto`, a mensagem já vem escrita (a pessoa só aperta enviar). */
export function linkWhatsApp(tel: string | null | undefined, texto?: string): string | null {
  if (!tel) return null;
  let d = tel.replace(/\D/g, '');
  // 0 de operadora antes do DDD ("044 99812-3456")
  if ((d.length === 11 || d.length === 12) && d[0] === '0' && d[1] !== '0') d = d.slice(1);
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  else if (!((d.length === 12 || d.length === 13) && d.startsWith('55'))) return null;
  return `https://wa.me/${d}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}

export function formatarTelefone(tel: string): string {
  const d = tel.replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return tel.trim();
}

/**
 * "LED buço" + "LED axila" -> "LED buço + axila". Tira a primeira palavra repetida dos seguintes.
 */
export function rotuloProcedimentos(nomes: string[]): string {
  if (!nomes.length) return '';
  const primeira = nomes[0].split(/\s+/)[0];
  return nomes
    .map((n, i) => {
      if (i === 0) return n;
      const partes = n.split(/\s+/);
      return partes.length > 1 && partes[0] === primeira ? partes.slice(1).join(' ') : n;
    })
    .join(' + ');
}

const PARTICULAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

/** Se ela digitou tudo minúsculo ("maria da silva"), arruma para "Maria da Silva". Senão respeita o que digitou. */
export function capitalizarNome(nome: string): string {
  const limpo = limparNome(nome);
  if (limpo !== limpo.toLowerCase()) return limpo;
  return limpo
    .split(' ')
    .map((p, i) => (i > 0 && PARTICULAS.has(p) ? p : p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1)))
    .join(' ');
}

/** "no Pix", "em dinheiro", "no cartão", "fica para pagar depois" */
export function fraseDoPagamento(p: string): string {
  return p === 'pix' ? 'no Pix' : p === 'dinheiro' ? 'em dinheiro' : p === 'cartao' ? 'no cartão' : 'fica para pagar depois';
}

/** Primeira letra maiúscula. */
export function maiuscula(s: string): string {
  return s ? s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1) : s;
}
