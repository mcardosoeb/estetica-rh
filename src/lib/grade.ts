/**
 * Grade de horários da semana (como no Google Agenda): posição proporcional ao tempo e
 * itens que se sobrepõem lado a lado. Regras puras, cobertas por testes.
 */

export interface ItemGrade {
  inicio: number;
  fim: number;
}

export interface NaGrade<T> {
  item: T;
  col: number;
  cols: number;
}

/**
 * Itens que se encostam no tempo formam um grupo; dentro do grupo cada item vai para a
 * primeira coluna livre, e todos do grupo dividem a largura pelo número de colunas.
 */
export function lado<T extends ItemGrade>(itens: T[]): NaGrade<T>[] {
  const ordem = itens.slice().sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
  const saida: NaGrade<T>[] = [];
  let grupo: NaGrade<T>[] = [];
  let fimColunas: number[] = [];
  let fimGrupo = -Infinity;
  const fechar = () => {
    for (const g of grupo) g.cols = fimColunas.length;
    saida.push(...grupo);
    grupo = [];
    fimColunas = [];
  };
  for (const it of ordem) {
    if (it.inicio >= fimGrupo) { fechar(); fimGrupo = -Infinity; }
    let c = fimColunas.findIndex(f => f <= it.inicio);
    if (c === -1) { c = fimColunas.length; fimColunas.push(it.fim); } else fimColunas[c] = it.fim;
    grupo.push({ item: it, col: c, cols: 1 });
    fimGrupo = Math.max(fimGrupo, it.fim);
  }
  fechar();
  return saida;
}

/** Faixa de horas que a grade mostra: o expediente e tudo o que estiver marcado, em horas cheias. */
export function faixaDeHoras(dias: { expediente: { abre: number; fecha: number } | null; itens: ItemGrade[] }[], padrao: [number, number] = [8 * 60, 19 * 60]): [number, number] {
  let de = Infinity, ate = -Infinity;
  for (const d of dias) {
    if (d.expediente) { de = Math.min(de, d.expediente.abre); ate = Math.max(ate, d.expediente.fecha); }
    for (const it of d.itens) { de = Math.min(de, it.inicio); ate = Math.max(ate, it.fim); }
  }
  if (!Number.isFinite(de)) [de, ate] = padrao;
  return [Math.max(0, Math.floor(de / 60) * 60), Math.min(24 * 60, Math.ceil(ate / 60) * 60)];
}
