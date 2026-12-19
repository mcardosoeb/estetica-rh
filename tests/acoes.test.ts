import { beforeEach, describe, expect, it } from 'vitest';
import { deLocal } from '@/lib/tempo';
import { chaveProcedimentos } from '@/lib/duracao';
import {
  cancelar, corrigirHorarios, criarAtendimento, criarCliente, desfazerMarcacao, ErroAgenda, faltou, finalizar,
  iniciar, previaFim, receber, restaurar, salvarProcedimento, type NovoAtendimento,
} from '@/servidor/acoes';
import { aReceber, gravarTempo, obterAtendimento, sugestaoDuracao, tempoSalvo, temposReais } from '@/servidor/agenda';
import { bancoEmMemoria, type Banco } from '@/servidor/banco';
import { novoId } from '@/servidor/ids';

/** Quarta-feira, expediente padrão 9h às 18h com almoço das 12h às 13h. */
const DIA = '2026-12-16';
const h = (hora: number, min = 0) => hora * 60 + min;
const em = (min: number) => deLocal(DIA, min);

let db: Banco;
let limpeza: string;
let ledAxila: string;
let carla: string;

beforeEach(() => {
  db = bancoEmMemoria();
  limpeza = salvarProcedimento(db, { nome: 'Limpeza de pele', preco: 18000, tempoMedio: 60 }, em(h(8)));
  ledAxila = salvarProcedimento(db, { nome: 'LED axila', preco: 7000, tempoMedio: 10 }, em(h(8)));
  carla = criarCliente(db, 'Carla Mendes', null, em(h(8)));
});

function marcar(inicio: number, duracao: number, outros: Partial<NovoAtendimento> = {}) {
  return criarAtendimento(db, 'demo', { id: novoId(), clienteId: carla, procedimentos: [limpeza], data: DIA, inicio, duracao, ...outros }, em(h(8)));
}

/** Um atendimento de limpeza de pele feito do início ao fim, com Iniciar e Finalizar. */
function fazer(inicio: number, real: number, extra: { lembrarMaisRapido?: number | null; atualizarPara?: number | null; pagamento?: 'pix' | 'depois' } = {}) {
  const a = marcar(inicio, 60, { forcar: true }).atendimento;
  iniciar(db, a.id, em(inicio));
  const foto = finalizar(db, a.id, { valor: 18000, pagamento: extra.pagamento ?? 'pix', lembrarMaisRapido: extra.lembrarMaisRapido, atualizarPara: extra.atualizarPara }, em(inicio + real));
  return { id: a.id, foto };
}

describe('marcar', () => {
  it('cobra a soma dos procedimentos, em centavos', () => {
    const r = marcar(h(9), 70, { procedimentos: [limpeza, ledAxila] });
    expect(r.atendimento.preco).toBe(25000);
    expect(r.atendimento.rotulo).toContain('Limpeza de pele');
  });

  it('o mesmo pedido enviado duas vezes não duplica', () => {
    const id = novoId();
    criarAtendimento(db, 'demo', { id, clienteId: carla, procedimentos: [limpeza], data: DIA, inicio: h(9), duracao: 60 }, em(h(8)));
    const r = criarAtendimento(db, 'demo', { id, clienteId: carla, procedimentos: [limpeza], data: DIA, inicio: h(9), duracao: 60 }, em(h(8)));
    expect(r.repetido).toBe(true);
    expect((db.prepare('SELECT COUNT(*) AS n FROM atendimentos').get() as { n: number }).n).toBe(1);
  });

  it('conflito avisa e só marca se ela confirmar', () => {
    marcar(h(9), 60);
    const r = marcar(h(9, 30), 30);
    expect(r.atendimento).toBeNull();
    expect(r.conflitos.map(c => c.quem)).toEqual(['Carla']);
    const forcado = marcar(h(9, 30), 30, { forcar: true });
    expect(forcado.atendimento.status).toBe('marcado');
  });

  it('o almoço também conta como conflito', () => {
    expect(marcar(h(11, 45), 30).conflitos.map(c => c.quem)).toContain('o almoço');
  });

  it('um atendimento cancelado libera o horário', () => {
    const a = marcar(h(9), 60).atendimento;
    cancelar(db, a.id, em(h(8)));
    expect(marcar(h(9), 60).conflitos).toEqual([]);
  });

  it('Desfazer logo depois de marcar apaga o atendimento', () => {
    const a = marcar(h(9), 60).atendimento;
    desfazerMarcacao(db, a.id, em(h(8)));
    expect(obterAtendimento(db, a.id)).toBeNull();
  });
});

describe('iniciar e finalizar', () => {
  it('só um atendimento por vez', () => {
    const a = marcar(h(9), 60).atendimento;
    const b = marcar(h(10), 60).atendimento;
    iniciar(db, a.id, em(h(9)));
    expect(() => iniciar(db, b.id, em(h(9, 5)))).toThrowError(ErroAgenda);
    try {
      iniciar(db, b.id, em(h(9, 5)));
    } catch (e) {
      expect((e as ErroAgenda).codigo).toBe('outro_em_atendimento');
    }
  });

  it('guarda o valor cobrado (pode ser diferente do preço) e a forma de pagamento', () => {
    const a = marcar(h(9), 60).atendimento;
    iniciar(db, a.id, em(h(9)));
    finalizar(db, a.id, { valor: 15000, pagamento: 'dinheiro' }, em(h(9, 58)));
    const f = obterAtendimento(db, a.id)!;
    expect(f.status).toBe('finalizado');
    expect(f.preco).toBe(18000);
    expect(f.valor).toBe(15000);
    expect(f.pagamento).toBe('dinheiro');
    expect(f.pago).toBe(true);
    expect([f.realInicio, f.realFim]).toEqual([h(9), h(9, 58)]);
  });

  it('pagar depois fica a receber até ela receber', () => {
    const { id } = fazer(h(9), 55, { pagamento: 'depois' });
    expect(obterAtendimento(db, id)!.pago).toBe(false);
    expect(aReceber(db).map(a => a.id)).toEqual([id]);
    receber(db, id, 'pix', em(h(15)));
    expect(obterAtendimento(db, id)!.pago).toBe(true);
    expect(aReceber(db)).toEqual([]);
  });

  it('não dá para finalizar duas vezes', () => {
    const { id } = fazer(h(9), 55);
    expect(() => finalizar(db, id, { valor: 18000, pagamento: 'pix' }, em(h(11)))).toThrowError(ErroAgenda);
  });
});

describe('tempo de cada cliente', () => {
  const chave = () => chaveProcedimentos([limpeza]);

  it('mais rápida que o previsto: o Finalizar já vem com "Lembrar" e a próxima marcação sugere esse tempo', () => {
    const a = marcar(h(9), 60).atendimento;
    iniciar(db, a.id, em(h(9)));
    const previa = previaFim(db, a.id, em(h(9, 43)))!;
    expect(previa.lembrarMaisRapido).toBe(45);
    finalizar(db, a.id, { valor: 18000, pagamento: 'pix', lembrarMaisRapido: previa.lembrarMaisRapido }, em(h(9, 43)));
    expect(tempoSalvo(db, carla, chave())).toMatchObject({ minutos: 45, origem: 'mais_rapido' });
    expect(sugestaoDuracao(db, carla, [limpeza]).minutos).toBe(45);
  });

  it('se ela desmarcar "Lembrar", nada muda', () => {
    fazer(h(9), 43, { lembrarMaisRapido: null });
    expect(tempoSalvo(db, carla, chave())).toBeNull();
  });

  it('mais lenta: o app não muda sozinho, só pergunta depois de três vezes seguidas', () => {
    gravarTempo(db, carla, chave(), 50, 'manual', em(h(8)));
    fazer(h(9), 65);
    fazer(h(10, 30), 65);
    const a = marcar(h(14), 60, { forcar: true }).atendimento;
    iniciar(db, a.id, em(h(14)));
    const previa = previaFim(db, a.id, em(h(15, 5)))!;
    expect(previa.perguntarAtualizar).toBe(65);
    expect(previa.lembrarMaisRapido).toBeNull();
    // sem a resposta dela, o tempo salvo continua
    finalizar(db, a.id, { valor: 18000, pagamento: 'pix' }, em(h(15, 5)));
    expect(tempoSalvo(db, carla, chave())!.minutos).toBe(50);
  });

  it('se ela aceitar "Atualizar", grava o novo tempo', () => {
    gravarTempo(db, carla, chave(), 50, 'manual', em(h(8)));
    fazer(h(9), 65, { atualizarPara: 65 });
    expect(tempoSalvo(db, carla, chave())).toMatchObject({ minutos: 65, origem: 'manual' });
  });

  it('uma medição que parece engano não entra na conta', () => {
    const { id } = fazer(h(9), 3);
    expect(obterAtendimento(db, id)!.medicaoValida).toBe(false);
    expect(temposReais(db, carla, chave())).toEqual([]);
  });

  it('sem tempo salvo, três atendimentos reais viram "costuma levar" (mediana, para cima de 5 em 5)', () => {
    fazer(h(9), 66);
    fazer(h(10, 15), 72);
    fazer(h(14), 69);
    const s = sugestaoDuracao(db, carla, [limpeza]);
    expect(s.minutos).toBe(70);
    expect(s.fonte).toBe('mediana');
  });

  it('Desfazer o Finalizar volta o atendimento e o tempo lembrado', () => {
    const { id, foto } = fazer(h(9), 43, { lembrarMaisRapido: 45 });
    expect(tempoSalvo(db, carla, chave())).not.toBeNull();
    restaurar(db, id, foto, em(h(9, 44)));
    expect(obterAtendimento(db, id)!.status).toBe('em_atendimento');
    expect(tempoSalvo(db, carla, chave())).toBeNull();
  });

  it('horário esquecido: finaliza sem medir e corrige depois', () => {
    const a = marcar(h(9), 60).atendimento;
    finalizar(db, a.id, { valor: 18000, pagamento: 'pix' }, em(h(17)));
    expect(obterAtendimento(db, a.id)!.realInicio).toBeNull();
    expect(temposReais(db, carla, chave())).toEqual([]);
    corrigirHorarios(db, a.id, h(9, 5), h(10), em(h(17, 5)));
    const c = obterAtendimento(db, a.id)!;
    expect([c.realInicio, c.realFim, c.medicaoValida]).toEqual([h(9, 5), h(10), true]);
    expect(temposReais(db, carla, chave())).toEqual([55]);
  });

  it('falta não conta como atendimento nem ensina tempo', () => {
    const a = marcar(h(9), 60).atendimento;
    faltou(db, a.id, em(h(9, 20)));
    expect(obterAtendimento(db, a.id)!.status).toBe('faltou');
    expect(temposReais(db, carla, chave())).toEqual([]);
  });
});
