import { beforeEach, describe, expect, it } from 'vitest';
import {
  dividir, estimar, ganhoPorHora, gradeLivre, intervaloTexto, periodo, previstoReal, resumoPerdas, tempoDoDia,
  textoVariacao, tituloGanho, tituloGrade, tituloPerdas, tituloPrevisto, type AtResultado, type DiaResultado,
} from '@/lib/resultados';
import { reais } from '@/lib/dinheiro';
import { deLocal } from '@/lib/tempo';
import { criarAtendimento, criarCliente, faltou, finalizar, iniciar, receber, salvarProcedimento, cancelar } from '@/servidor/acoes';
import { bancoEmMemoria, type Banco } from '@/servidor/banco';
import { novoId } from '@/servidor/ids';
import { resultados } from '@/servidor/resultados';
import { salvarDespesa } from '@/servidor/despesas';

const h = (hora: number, min = 0) => hora * 60 + min;
const EXP = { abre: h(9), fecha: h(18), almoco: [h(12), h(13)] as [number, number] };

let seq = 0;
function at(p: Partial<AtResultado> & { inicio: number; fim: number }): AtResultado {
  seq++;
  return {
    id: `a${seq}`, chave: 'limpeza', data: '2026-12-15', status: 'finalizado', realInicio: null, realFim: null, medicaoValida: null,
    preco: 18000, valor: null, pago: true, procedimentos: [{ id: 'limpeza', nome: 'Limpeza de pele', preco: 18000, tempo: 60 }], ...p,
  };
}

function dia(ats: AtResultado[], extra: Partial<DiaResultado> = {}): DiaResultado {
  return { data: '2026-12-15', expediente: EXP, limite: 1440, bloqueios: [], atendimentos: ats, ...extra };
}

describe('período', () => {
  it('mês em andamento vai até hoje e compara com o mesmo pedaço do mês anterior', () => {
    const p = periodo('mes', '2026-12-20', '2026-12-20');
    expect(p).toMatchObject({ de: '2026-12-01', ate: '2026-12-31', ateContado: '2026-12-20', rotulo: 'Dezembro', emAndamento: true, futuro: false });
    expect(p.anterior).toEqual({ de: '2026-11-01', ate: '2026-11-20', rotulo: '1 a 20 de novembro' });
  });

  it('no dia 31, o mês anterior mais curto vai até o último dia dele', () => {
    expect(periodo('mes', '2027-03-31', '2027-03-31').anterior).toMatchObject({ de: '2027-02-01', ate: '2027-02-28' });
  });

  it('mês que já passou compara inteiro com o mês anterior inteiro, e janeiro volta para dezembro', () => {
    const p = periodo('mes', '2026-01-10', '2026-12-20');
    expect(p).toMatchObject({ de: '2026-01-01', ate: '2026-01-31', ateContado: '2026-01-31', emAndamento: false, rotulo: 'Janeiro' });
    expect(p.anterior).toMatchObject({ de: '2025-12-01', ate: '2025-12-31', rotulo: '1 a 31 de dezembro de 2025' });
  });

  it('semana vai de segunda a domingo; em andamento, compara até o mesmo dia da semana passada', () => {
    const p = periodo('semana', '2026-12-19', '2026-12-19'); // sábado
    expect(p).toMatchObject({ de: '2026-12-14', ate: '2026-12-20', ateContado: '2026-12-19', rotulo: '14 a 20 de dezembro' });
    expect(p.anterior).toMatchObject({ de: '2026-12-07', ate: '2026-12-12' });
  });

  it('período livre: datas trocadas se acertam, o anterior tem o mesmo tamanho e o máximo é um ano', () => {
    const p = periodo('periodo', '2026-11-30', '2026-12-20', '2026-11-01');
    expect(p).toMatchObject({ de: '2026-11-01', ate: '2026-11-30', rotulo: '1 a 30 de novembro' });
    expect(p.anterior).toMatchObject({ de: '2026-10-02', ate: '2026-10-31' });
    expect(periodo('periodo', '2024-01-01', '2026-12-20', '2026-12-01').ate).toBe('2024-12-31');
  });

  it('período no futuro não tem o que contar', () => {
    expect(periodo('mes', '2027-01-05', '2026-12-20')).toMatchObject({ futuro: true, emAndamento: false, rotulo: 'Janeiro de 2027' });
  });

  it('textos de intervalo', () => {
    expect(intervaloTexto('2026-11-28', '2026-12-04', 2026)).toBe('28 de novembro a 4 de dezembro');
    expect(intervaloTexto('2025-12-29', '2026-01-04', 2026)).toBe('29 de dezembro de 2025 a 4 de janeiro de 2026');
    expect(intervaloTexto('2026-12-04', '2026-12-04', 2026)).toBe('4 de dezembro');
  });
});

describe('ganho por hora', () => {
  it('combinação divide o valor pelo preço e o tempo pelo tempo de cada procedimento', () => {
    const a = at({
      inicio: h(10), fim: h(11), valor: 23000, realInicio: h(10), realFim: h(10, 40), medicaoValida: true,
      procedimentos: [{ id: 'a', nome: 'A', preco: 10000, tempo: 20 }, { id: 'b', nome: 'B', preco: 15000, tempo: 30 }],
    });
    expect(dividir(a)).toEqual([{ id: 'a', nome: 'A', valor: 9200, minutos: 16 }, { id: 'b', nome: 'B', valor: 13800, minutos: 24 }]);
  });

  it('usa o tempo real quando foi medido direito; senão, o tempo marcado', () => {
    const g = ganhoPorHora([
      at({ inicio: h(9), fim: h(10), realInicio: h(9), realFim: h(9, 45), medicaoValida: true }), // 180 em 45 min
      at({ inicio: h(10), fim: h(11), realInicio: h(10), realFim: h(14), medicaoValida: false }), // esqueceu: vale 60 min
      at({ inicio: h(11), fim: h(12) }), // sem medição: 60 min
      at({ inicio: h(14), fim: h(15), status: 'faltou' }), // não entra
    ]);
    expect(g.feitos).toBe(3);
    expect(g.minutos).toBe(165);
    expect(g.procedimentos).toHaveLength(1);
    expect(g.procedimentos[0]).toMatchObject({ atendimentos: 3, comTempoReal: 1, valor: 54000, porHora: Math.round(54000 / 165 * 60) });
    expect(g.mediaHora).toBeNull(); // menos de 5 atendimentos: poucos dados para a média
  });

  it('ordena do que mais rende para o que menos rende e separa os com poucos atendimentos', () => {
    const pisom = { id: 'p', nome: 'Laser PISOM', preco: 35000, tempo: 40 };
    const sobr = { id: 's', nome: 'Sobrancelha', preco: 6000, tempo: 20 };
    const lista = [
      ...[0, 1, 2].map(i => at({ inicio: h(9 + i), fim: h(9 + i, 40), preco: 35000, procedimentos: [pisom], chave: 'p' })),
      ...[0, 1, 2].map(i => at({ inicio: h(14 + i), fim: h(14 + i, 20), preco: 6000, procedimentos: [sobr], chave: 's' })),
      at({ inicio: h(17), fim: h(18) }),
    ];
    const g = ganhoPorHora(lista);
    expect(g.procedimentos.map(p => p.nome)).toEqual(['Laser PISOM', 'Sobrancelha']);
    expect(g.procedimentos[0].porHora).toBe(52500);
    expect(g.poucos).toEqual([{ id: 'limpeza', nome: 'Limpeza de pele', atendimentos: 1 }]);
    expect(g.mediaHora).toBe(Math.round((35000 * 3 + 6000 * 3 + 18000) / (40 * 3 + 20 * 3 + 60) * 60));
    expect(tituloGanho(g.procedimentos)).toBe(`Laser PISOM é o que mais rende por hora: ${reais(52500)}`);
    expect(tituloGanho([])).toMatch(/poucos atendimentos/);
  });
});

describe('tempo do dia', () => {
  it('separa livre, perdido com falta e cancelamento, e não conta nada duas vezes', () => {
    const t = tempoDoDia(dia([
      at({ inicio: h(9), fim: h(10) }),
      at({ inicio: h(10), fim: h(11), realInicio: h(10), realFim: h(11, 20), medicaoValida: true }), // passou: ocupa até 11h20
      at({ inicio: h(14), fim: h(15), status: 'cancelado' }), // ficou vazio
      at({ inicio: h(15), fim: h(16), status: 'faltou' }),
      at({ inicio: h(15), fim: h(16) }), // outra cliente pegou o horário da falta
    ], { bloqueios: [[h(16), h(17)]] }), 0, 5);
    expect(t.disponivel).toBe(420); // 8h de expediente sem almoço, menos 1h de compromisso
    expect(t.livre).toBe(40 + 60 + 60); // 11h20-12h, 13h-14h, 17h-18h
    expect(t.perdido).toBe(60);
    expect(t.perdas).toEqual([
      expect.objectContaining({ status: 'faltou', vazio: 0, contaValor: false }),
      expect.objectContaining({ status: 'cancelado', vazio: 60, contaValor: true }),
    ]);
    expect([t.livreManha, t.livreTarde, t.dispManha, t.dispTarde]).toEqual([40, 120, 180, 240]);
  });

  it('respeita o intervalo entre atendimentos e ignora sobras menores que o procedimento mais curto', () => {
    const ats = [at({ inicio: h(9), fim: h(10) }), at({ inicio: h(10, 30), fim: h(12) })];
    expect(tempoDoDia(dia(ats), 0, 5).livre).toBe(30 + 300);
    expect(tempoDoDia(dia(ats), 10, 5).livre).toBe(10 + 300); // 10h10-10h20 e a tarde (o almoço separa)
    expect(tempoDoDia(dia(ats), 0, 45).livre).toBe(300); // 30 min não cabe o procedimento mais curto
  });

  it('hoje conta só até agora; atendimento em andamento ocupa até agora', () => {
    const t = tempoDoDia(dia([
      at({ inicio: h(9), fim: h(10), status: 'cancelado' }),
      at({ inicio: h(13, 45), fim: h(14, 15), status: 'em_atendimento', realInicio: h(13, 45) }), // ainda não finalizou
      at({ inicio: h(16), fim: h(17), status: 'marcado' }),
    ], { limite: h(14, 30) }), 0, 5);
    expect(t.disponivel).toBe(180 + 90);
    expect(t.perdas[0]).toMatchObject({ vazio: 60, contaValor: true });
    expect(t.livre).toBe(120 + 45); // 10h-12h e 13h-13h45
  });

  it('falta de hoje que ainda está acontecendo conta só o pedaço que já passou', () => {
    const t = tempoDoDia(dia([at({ inicio: h(14), fim: h(15), status: 'faltou' })], { limite: h(14, 30) }), 0, 5);
    expect(t.perdas[0]).toMatchObject({ vazio: 30, contaValor: true });
    expect(t.perdido).toBe(30);
  });

  it('dia inteiro ocupado no Google não tem horas livres, mas a falta ainda conta o valor', () => {
    const t = tempoDoDia(dia([at({ inicio: h(9), fim: h(10), status: 'faltou' })], { bloqueios: [[0, 1440]] }), 0, 5);
    expect([t.disponivel, t.livre, t.perdido]).toEqual([0, 0, 0]);
    expect(t.perdas[0].contaValor).toBe(true);
  });

  it('dois cancelamentos no mesmo horário contam uma vez só', () => {
    const t = tempoDoDia(dia([
      at({ inicio: h(14), fim: h(15), status: 'cancelado' }),
      at({ inicio: h(14), fim: h(15), status: 'cancelado' }),
    ]), 0, 5);
    const p = resumoPerdas([t]);
    expect(p).toMatchObject({ cancelamentos: 2, cancelamentosValor: 18000, reaproveitados: 1, minutos: 60 });
    expect(tituloPerdas(p)).toBe(`2 cancelamentos: ${reais(18000)} que não entraram`);
  });

  it('folga não tem horas, e títulos de perdas sem valor', () => {
    expect(tempoDoDia(dia([], { expediente: null }), 0, 5).disponivel).toBe(0);
    expect(tituloPerdas({ faltas: 0, faltasValor: 0, cancelamentos: 0, cancelamentosValor: 0, reaproveitados: 0, minutos: 0 }))
      .toBe('Nenhuma falta ou cancelamento no período');
    expect(tituloPerdas({ faltas: 1, faltasValor: 0, cancelamentos: 0, cancelamentosValor: 0, reaproveitados: 1, minutos: 0 }))
      .toBe('1 falta, com o horário preenchido de novo');
  });
});

describe('onde sobra horário', () => {
  it('média por dia da semana e parte do dia; o título diz onde mais sobra', () => {
    const terca1 = tempoDoDia(dia([at({ inicio: h(9), fim: h(12) })], { data: '2026-12-08' }), 0, 5); // tarde livre: 5h
    const terca2 = tempoDoDia(dia([at({ inicio: h(9), fim: h(12) }), at({ inicio: h(13), fim: h(17) })], { data: '2026-12-15' }), 0, 5); // 1h
    const sabado = tempoDoDia(dia([], { data: '2026-12-12', expediente: { abre: h(9), fecha: h(13), almoco: null } }), 0, 5);
    const grade = gradeLivre([terca1, terca2, sabado]);
    expect(grade.map(g => g.nome)).toEqual(['Terça', 'Sábado']);
    expect(grade[0].tarde).toEqual({ dias: 2, disponivel: 600, livre: 360, media: 180 });
    expect(grade[0].manha).toEqual({ dias: 2, disponivel: 360, livre: 0, media: 0 });
    expect(grade[1].manha?.media).toBe(180);
    expect(grade[1].tarde?.media).toBe(60);
    expect(tituloGrade(grade)).toBe('Terça à tarde é quando mais sobra horário: 3h livre por dia, em média');
    expect(tituloGrade(gradeLivre([sabado]))).toBe('Sábado de manhã foi quando mais sobrou horário: 3h livre');
    expect(tituloGrade([])).toBe('Ainda não há expediente passado neste período');
    // sábado de manhã, antes da tarde: a tarde ainda não passou (não é "fechado")
    const sabadoCedo = tempoDoDia(dia([], { data: '2026-12-19', limite: h(10), expediente: { abre: h(9), fecha: h(13), almoco: null } }), 0, 5);
    const g2 = gradeLivre([sabadoCedo]);
    expect(g2[0].manha).toMatchObject({ dias: 1, media: 60 });
    expect(g2[0].tarde).toEqual({ dias: 0, disponivel: 0, livre: 0, media: 0 });
    // dia todo tomado por compromissos conta como zero livre
    const ocupado = tempoDoDia(dia([], { data: '2026-12-22', bloqueios: [[0, 1440]] }), 0, 5);
    expect(gradeLivre([terca1, ocupado])[0].tarde).toMatchObject({ dias: 2, media: 150 });
  });
});

describe('previsto e real', () => {
  it('mostra o que costuma passar do horário, com folga de 5 minutos', () => {
    const limpezas = [65, 75, 72, 58].map((real, i) => at({ inicio: h(9 + i), fim: h(10 + i), realInicio: h(9 + i), realFim: h(9 + i) + real, medicaoValida: true }));
    const axilas = [10, 12, 9].map((real, i) => at({
      chave: 'axila', inicio: h(14 + i), fim: h(14 + i, 10), realInicio: h(14 + i), realFim: h(14 + i) + real, medicaoValida: true,
      procedimentos: [{ id: 'axila', nome: 'LED axila', preco: 7000, tempo: 10 }],
    }));
    const r = previstoReal([...limpezas, ...axilas, at({ inicio: h(17), fim: h(18) })]);
    expect(r.medidos).toBe(7);
    expect(r.grupos).toEqual([
      { chave: 'limpeza', rotulo: 'Limpeza de pele', medidos: 4, passou: 2, diferencaMedia: 8 },
      { chave: 'axila', rotulo: 'LED axila', medidos: 3, passou: 0, diferencaMedia: 0 },
    ]);
    expect(tituloPrevisto(r.grupos)).toBe('Limpeza de pele costuma passar do horário: 2 de 4 vezes');
    expect(tituloPrevisto(r.grupos.slice(1))).toBe('Os atendimentos costumam caber no horário marcado');
    expect(tituloPrevisto([])).toMatch(/poucos atendimentos/);
  });
});

describe('comparação e estimativa', () => {
  it('variação em texto, sem comparação quando o período anterior não tem dados', () => {
    expect(textoVariacao(250000, 220000, reais, '1 a 19 de novembro')).toEqual({ sentido: 'mais', texto: `${reais(30000)} a mais que em 1 a 19 de novembro` });
    expect(textoVariacao(10, 12, n => `${n} atendimentos`, 'novembro')).toEqual({ sentido: 'menos', texto: '2 atendimentos a menos que em novembro' });
    expect(textoVariacao(5, 5, String, 'novembro')?.sentido).toBe('igual');
    expect(textoVariacao(5, 0, String, 'novembro', false)).toBeNull();
  });

  it('estimativa: horas livres vezes ganho médio por hora, de 10 em 10 reais', () => {
    expect(estimar(90, 20000)).toBe(30000);
    expect(estimar(95, 18100)).toBe(29000); // 286,58 -> 290
    expect(estimar(0, 20000)).toBeNull();
    expect(estimar(120, null)).toBeNull();
  });
});

/* ------------------------------------------------------------------ com o banco */

describe('resultados do banco', () => {
  /** Terça, 15 de dezembro de 2026; expediente padrão 9h às 18h, almoço 12h às 13h. */
  const DIA = '2026-12-15';
  const em = (data: string, min: number) => deLocal(data, min);
  let db: Banco;
  let limpeza: string;
  let carla: string;

  beforeEach(() => {
    db = bancoEmMemoria();
    limpeza = salvarProcedimento(db, { nome: 'Limpeza de pele', preco: 18000, tempoMedio: 60 }, em('2026-10-01', h(8)));
    carla = criarCliente(db, 'Carla Mendes', null, em('2026-10-01', h(8)));
  });

  function fazer(data: string, inicio: number, real: number, pagamento: 'pix' | 'depois' = 'pix', valor = 18000) {
    const a = criarAtendimento(db, 'demo', { id: novoId(), clienteId: carla, procedimentos: [limpeza], data, inicio, duracao: 60, forcar: true }, em(data, h(8))).atendimento!;
    iniciar(db, a.id, em(data, inicio));
    finalizar(db, a.id, { valor, pagamento }, em(data, inicio + real));
    return a.id;
  }

  function marcar(data: string, inicio: number) {
    return criarAtendimento(db, 'demo', { id: novoId(), clienteId: carla, procedimentos: [limpeza], data, inicio, duracao: 60, forcar: true }, em(data, h(8))).atendimento!.id;
  }

  it('recebido pela data do pagamento, a receber do período e lucro só com despesas', () => {
    fazer('2026-11-10', h(9), 60, 'depois'); // de novembro, paga em dezembro
    const nov = db.prepare('SELECT id FROM atendimentos').get() as { id: string };
    receber(db, nov.id, 'pix', em('2026-12-02', h(10)));
    fazer(DIA, h(9), 60);
    fazer(DIA, h(10), 55, 'depois');
    const agora = em(DIA, h(15));
    let r = resultados(db, agora, { modo: 'mes', referencia: null, ate: null });
    expect(r.dinheiro).toMatchObject({ recebido: 36000, aReceber: 18000, aReceberQtd: 1, despesas: 0, lucro: null });
    expect(r.atendimentos.feitos).toBe(2);
    expect(r.poucosDados).toBe(true);

    salvarDespesa(db, { data: '2026-12-05', descricao: 'Aluguel da sala', valor: 95000 }, agora);
    salvarDespesa(db, { data: '2026-11-05', descricao: 'Aluguel da sala', valor: 95000 }, agora);
    r = resultados(db, agora, { modo: 'mes', referencia: null, ate: null });
    expect(r.dinheiro).toMatchObject({ despesas: 95000, lucro: 36000 - 95000 });
    expect(r.despesas).toHaveLength(1);
    expect(r.sugestoesDespesa).toEqual(['Aluguel da sala']);
  });

  it('compara com o mesmo pedaço do mês anterior, até a mesma hora', () => {
    faltou(db, marcar('2026-11-02', h(9)), em('2026-11-02', h(10))); // o app já estava em uso no começo de novembro
    fazer('2026-11-15', h(9), 60); // dentro de 1 a 15 de novembro, antes das 15h
    fazer('2026-11-15', h(16), 60); // depois das 15h: fica de fora
    fazer('2026-11-20', h(9), 60); // depois do dia 15: fica de fora
    fazer(DIA, h(9), 60);
    const r = resultados(db, em(DIA, h(15)), { modo: 'mes', referencia: null, ate: null });
    expect(r.periodo.anterior.rotulo).toBe('1 a 15 de novembro');
    expect(r.dinheiro.recebidoAnterior).toBe(18000);
    expect(r.atendimentos).toMatchObject({ feitos: 1, feitosAnterior: 1, anteriorTemDados: true });
  });

  it('sem dados no começo do período anterior, não compara', () => {
    fazer(DIA, h(9), 60);
    const r = resultados(db, em(DIA, h(15)), { modo: 'mes', referencia: null, ate: null });
    expect(r.atendimentos.anteriorTemDados).toBe(false);
  });

  it('horas livres descontam compromissos do Google e faltas; o futuro não entra', () => {
    fazer(DIA, h(9), 60);
    faltou(db, marcar(DIA, h(10)), em(DIA, h(10, 30)));
    cancelar(db, marcar(DIA, h(16)), em(DIA, h(9)));
    marcar('2026-12-16', h(9)); // amanhã
    db.prepare(`INSERT INTO eventos_google (google_id, titulo, inicio, fim, dia_inteiro, livre, origem) VALUES ('ev1', 'Dentista', ?, ?, 0, 0, 'google')`)
      .run(new Date(em(DIA, h(14))).toISOString(), new Date(em(DIA, h(15))).toISOString());
    const r = resultados(db, em(DIA, h(17)), { modo: 'semana', referencia: DIA, ate: null });
    // segunda (14) inteira livre: 8h. Terça até 17h: 9h-12h e 13h-17h = 7h, menos 1h de dentista = 6h
    expect(r.tempo.disponivel).toBe(480 + 360);
    // terça: 9h-10h atendendo, 10h-11h falta, 16h-17h cancelado; livre 11h-12h, 13h-14h e 15h-16h
    expect(r.tempo.livre).toBe(480 + 180);
    expect(r.tempo.perdido).toBe(120);
    expect(r.perdas).toMatchObject({ faltas: 1, faltasValor: 18000, cancelamentos: 1, cancelamentosValor: 18000 });
    expect(r.semFinalizar).toBe(0);
    expect(r.tempo.grade.map(g => g.nome)).toEqual(['Segunda', 'Terça']);
  });

  it('período futuro volta vazio, sem erro', () => {
    const r = resultados(db, em(DIA, h(15)), { modo: 'mes', referencia: '2027-01-10', ate: null });
    expect(r.periodo.futuro).toBe(true);
    expect(r.tempo.grade).toEqual([]);
    expect(r.dinheiro.recebido).toBe(0);
  });
});
