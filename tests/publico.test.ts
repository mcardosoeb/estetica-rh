import { beforeEach, describe, expect, it } from 'vitest';
import { deLocal } from '@/lib/tempo';
import { criarAtendimento, criarCliente, ErroAgenda, salvarProcedimento } from '@/servidor/acoes';
import { obterAtendimento } from '@/servidor/agenda';
import { bancoEmMemoria, type Banco } from '@/servidor/banco';
import { novoId } from '@/servidor/ids';
import {
  agendarPublico, digitosTelefone, gravarAjustesLink, horariosPublicos, lerAjustesLink, marcarVistos, novosPeloLink, paginaPublica,
} from '@/servidor/publico';

/** Quarta-feira, expediente padrão 9h às 18h com almoço das 12h às 13h. Agora: 8h. */
const DIA = '2026-12-16';
const h = (hora: number, min = 0) => hora * 60 + min;
const AGORA = deLocal(DIA, h(8));

let db: Banco;
let limpeza: string;
let led: string;
let oculto: string;

beforeEach(() => {
  db = bancoEmMemoria();
  limpeza = salvarProcedimento(db, { nome: 'Limpeza de pele', preco: 18000, tempoMedio: 60 }, AGORA);
  led = salvarProcedimento(db, { nome: 'LED axila', preco: 7000, tempoMedio: 10 }, AGORA);
  oculto = salvarProcedimento(db, { nome: 'Peeling', preco: 15000, tempoMedio: 40 }, AGORA);
  gravarAjustesLink(db, { ativo: true, antecedencia: 120, ocultos: [oculto] });
});

const pedido = (extra: Partial<Parameters<typeof agendarPublico>[3]> = {}) => ({
  procedimentos: [limpeza], data: DIA, inicio: h(10), nome: 'laura maria', telefone: '(44) 99812-3456', ...extra,
});

describe('página pública', () => {
  it('nos dados reais começa fechada; na demonstração, aberta', () => {
    const novo = bancoEmMemoria();
    expect(lerAjustesLink(novo, 'real').ativo).toBe(false);
    expect(lerAjustesLink(novo, 'demo').ativo).toBe(true);
    expect(paginaPublica(novo, 'real', AGORA).procedimentos).toEqual([]);
  });

  it('mostra só os procedimentos escolhidos para o link, sem dados de clientes', () => {
    const p = paginaPublica(db, 'real', AGORA);
    expect(p.procedimentos.map(x => x.nome)).toEqual(expect.arrayContaining(['Limpeza de pele', 'LED axila']));
    expect(p.procedimentos.some(x => x.id === oculto)).toBe(false);
    expect(JSON.stringify(p)).not.toMatch(/telefone|cliente/i);
  });

  it('horários respeitam a antecedência, o almoço e o que já está marcado', () => {
    const carla = criarCliente(db, 'Carla', null, AGORA);
    criarAtendimento(db, 'real', { id: novoId(), clienteId: carla, procedimentos: [limpeza], data: DIA, inicio: h(14), duracao: 60 }, AGORA);
    const r = horariosPublicos(db, 'real', AGORA, [limpeza]);
    const hoje = r.dias.find(d => d.data === DIA)!;
    expect(hoje.inicios[0]).toBe(h(10)); // 8h + 2h de antecedência
    expect(hoje.inicios).not.toContain(h(11, 15)); // passaria do almoço
    expect(hoje.inicios).not.toContain(h(13, 30)); // bate com a Carla às 14h
    expect(hoje.inicios.every(i => i % 15 === 0)).toBe(true);
  });

  it('procedimento escondido não pode ser marcado pelo link', () => {
    expect(() => horariosPublicos(db, 'real', AGORA, [oculto])).toThrow(ErroAgenda);
  });
});

describe('agendar pelo link', () => {
  it('cria a cliente pelo WhatsApp, marca e aparece como novo para ela', () => {
    const r = agendarPublico(db, 'real', AGORA, pedido());
    expect(r).toMatchObject({ data: DIA, inicio: h(10), fim: h(11), nome: 'Laura' });
    const novos = novosPeloLink(db, AGORA);
    expect(novos).toHaveLength(1);
    expect(novos[0].cliente).toBe('Laura Maria');
    expect(obterAtendimento(db, novos[0].id)?.origem).toBe('link');
    marcarVistos(db);
    expect(novosPeloLink(db, AGORA)).toHaveLength(0);
  });

  it('a mesma cliente (mesmo WhatsApp em outro formato) não vira cadastro duplicado', () => {
    agendarPublico(db, 'real', AGORA, pedido());
    agendarPublico(db, 'real', AGORA, pedido({ procedimentos: [led], inicio: h(15), telefone: '+55 44 99812 3456', nome: 'Laura' }));
    const n = db.prepare('SELECT COUNT(*) AS n FROM clientes').get() as { n: number };
    expect(n.n).toBe(1);
  });

  it('horário ocupado nesse meio tempo, antes da antecedência ou link fechado: recusa', () => {
    agendarPublico(db, 'real', AGORA, pedido());
    expect(() => agendarPublico(db, 'real', AGORA, pedido({ telefone: '44988887777' }))).toThrow(/ocupado/);
    expect(() => agendarPublico(db, 'real', AGORA, pedido({ inicio: h(9), telefone: '44988887777' }))).toThrow(/ocupado/);
    gravarAjustesLink(db, { ativo: false });
    expect(() => agendarPublico(db, 'real', AGORA, pedido({ inicio: h(16), telefone: '44988887777' }))).toThrow(/fechado|não está aberto/);
  });

  it('robô (campo escondido), telefone sem DDD e excesso de horários do mesmo número são recusados', () => {
    expect(() => agendarPublico(db, 'real', AGORA, pedido({ site: 'http://spam' }))).toThrow(ErroAgenda);
    expect(() => agendarPublico(db, 'real', AGORA, pedido({ telefone: '9981-2345' }))).toThrow(/DDD/);
    agendarPublico(db, 'real', AGORA, pedido({ procedimentos: [led], inicio: h(10) }));
    agendarPublico(db, 'real', AGORA, pedido({ procedimentos: [led], inicio: h(15) }));
    agendarPublico(db, 'real', AGORA, pedido({ procedimentos: [led], inicio: h(16, 30) }));
    expect(() => agendarPublico(db, 'real', AGORA, pedido({ procedimentos: [led], inicio: h(17, 15) }))).toThrow(/já tem horários/);
  });

  it('telefone: tira o 55 e o 0 da operadora para comparar', () => {
    expect(digitosTelefone('+55 (44) 99812-3456')).toBe('44998123456');
    expect(digitosTelefone('044 99812-3456')).toBe('44998123456');
  });
});
