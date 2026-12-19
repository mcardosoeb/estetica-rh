/** Dinheiro sempre em centavos (inteiros) para não errar conta com vírgula. */

const NBSP = '\u00a0';

/** 18000 -> "R$ 180", 18050 -> "R$ 180,50", 123450 -> "R$ 1.234,50" */
export function reais(centavos: number): string {
  const negativo = centavos < 0;
  const abs = Math.abs(Math.round(centavos));
  const inteiro = abs % 100 === 0;
  const texto = (abs / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: inteiro ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${negativo ? '−' : ''}R$${NBSP}${texto}`;
}

/** Aceita "180", "180,5", "180,50", "1.234,50", "R$ 90". Devolve null se não entender. */
export function centavosDeTexto(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, '').trim();
  if (!limpo) return null;
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, frac = ''] = limpo.replace(/\./g, '').split(',');
  return Number(inteiro) * 100 + Number(frac.padEnd(2, '0'));
}

/** Soma segura em centavos. */
export function somar(valores: number[]): number {
  return valores.reduce((t, v) => t + Math.round(v), 0);
}
