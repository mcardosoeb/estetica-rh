import { describe, expect, it } from 'vitest';
import { capitalizarNome, fraseDoPagamento, linkWhatsApp, listaE, listaOu, nomeCurto, rotuloProcedimentos } from '@/lib/texto';
import { centavosDeTexto, reais } from '@/lib/dinheiro';

describe('textos', () => {
  it('arruma nome digitado em minúsculas, respeitando partículas', () => {
    expect(capitalizarNome('  maria   da silva ')).toBe('Maria da Silva');
    expect(capitalizarNome('ana paula e souza')).toBe('Ana Paula e Souza');
    expect(capitalizarNome('DÉBORA')).toBe('DÉBORA');
    expect(capitalizarNome('Kátia de Oliveira')).toBe('Kátia de Oliveira');
  });
  it('listas e nomes curtos', () => {
    expect(listaOu(['9h', '14h', '15h30'])).toBe('9h, 14h ou 15h30');
    expect(listaE(['Ana', 'Luana'])).toBe('Ana e Luana');
    expect(nomeCurto('Patrícia Andrade')).toBe('Patrícia A.');
    expect(rotuloProcedimentos(['LED buço', 'LED axila'])).toBe('LED buço + axila');
    expect(rotuloProcedimentos(['Limpeza de pele', 'Sobrancelha'])).toBe('Limpeza de pele + Sobrancelha');
  });
  it('pagamento em frase', () => {
    expect(fraseDoPagamento('pix')).toBe('no Pix');
    expect(fraseDoPagamento('depois')).toBe('fica para pagar depois');
  });
});

describe('dinheiro em centavos', () => {
  it('formata reais', () => {
    expect(reais(18000)).toBe('R$\u00a0180');
    expect(reais(18050)).toBe('R$\u00a0180,50');
    expect(reais(123450)).toBe('R$\u00a01.234,50');
    expect(reais(-5000)).toBe('−R$\u00a050');
  });
  it('lê o que ela digitou', () => {
    expect(centavosDeTexto('180')).toBe(18000);
    expect(centavosDeTexto('180,5')).toBe(18050);
    expect(centavosDeTexto('R$ 1.234,50')).toBe(123450);
    expect(centavosDeTexto('abc')).toBeNull();
    expect(centavosDeTexto('')).toBeNull();
  });
});

describe('linkWhatsApp', () => {
  it('abre a conversa direto, com o 55 do Brasil', () => {
    expect(linkWhatsApp('(44) 99812-3456')).toBe('https://wa.me/5544998123456');
    expect(linkWhatsApp('(44) 99812-3456', 'Olá! Às 9h & tal')).toBe('https://wa.me/5544998123456?text=Ol%C3%A1!%20%C3%80s%209h%20%26%20tal');
    expect(linkWhatsApp('44 3642-1234')).toBe('https://wa.me/554436421234');
    expect(linkWhatsApp('+55 44 99812-3456')).toBe('https://wa.me/5544998123456');
    expect(linkWhatsApp('044 99812-3456')).toBe('https://wa.me/5544998123456');
  });
  it('sem número que sirva, não há link', () => {
    expect(linkWhatsApp(null)).toBeNull();
    expect(linkWhatsApp('99812-3456')).toBeNull();
    expect(linkWhatsApp('ligar na recepção')).toBeNull();
  });
});
