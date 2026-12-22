import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  alertasDaFicha, areasPeloNome, categoriaPeloNome, resumoEvolucaoPele, situacaoPlano, type Ficha,
} from '@/lib/evolucao';
import { deLocal } from '@/lib/tempo';
import { criarAtendimento, criarCliente, finalizar, iniciar, salvarProcedimento } from '@/servidor/acoes';
import { bancoEmMemoria, migrar, MIGRACOES_MUNDO, preencherCategorias, VERSAO_MUNDO, type Banco } from '@/servidor/banco';
import {
  assinarTermo, criarConvite, evolucaoDaCliente, gravarChecagem, lerFicha, paginaConvite, perguntasPos, responderConvite,
  salvarAvaliacao, salvarFicha, salvarFoto, salvarPlano, salvarRegistros, saudeDoAtendimento, conviteSeFaltarFicha,
} from '@/servidor/evolucao';
import { novoId } from '@/servidor/ids';

const DIA = '2026-12-16';
const h = (hora: number, min = 0) => hora * 60 + min;
const em = (min: number, dia = DIA) => deLocal(dia, min);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

const ficha = (sims: Record<string, string | null> = {}, extra: Partial<Ficha> = {}): Ficha => ({
  respostas: Object.fromEntries(Object.entries(sims).map(([k, d]) => [k, d ? { sim: true, detalhe: d } : { sim: true }])),
  fototipo: 3, tipoPele: 'Mista', peloCor: 'Preto', peloEspessura: 'Grosso', ...extra,
});

let db: Banco;
let led: string;
let pisom: string;
let ana: string;

beforeEach(() => {
  db = bancoEmMemoria();
  led = salvarProcedimento(db, { nome: 'LED axila', preco: 7000, tempoMedio: 10 }, em(h(8)));
  pisom = salvarProcedimento(db, { nome: 'Laser PISOM', preco: 35000, tempoMedio: 40 }, em(h(8)));
  ana = criarCliente(db, 'Ana Paula Silva', '(44) 99812-3456', em(h(8)));
});

function atendimento(procs: string[], dia = DIA, inicio = h(10)) {
  const a = criarAtendimento(db, 'demo', { id: novoId(), clienteId: ana, procedimentos: procs, data: dia, inicio, duracao: 30, forcar: true }, em(h(8), dia)).atendimento!;
  return a.id;
}

describe('regras', () => {
  it('adivinha o tipo pelo nome do procedimento', () => {
    expect(categoriaPeloNome('LED buço')).toBe('led');
    expect(categoriaPeloNome('Laser PISOM')).toBe('laser');
    expect(categoriaPeloNome('Limpeza de pele')).toBe('facial');
    expect(categoriaPeloNome('Sobrancelha')).toBe('outro');
  });

  it('acha as áreas pelo nome', () => {
    expect(areasPeloNome('LED buço')).toEqual(['buco']);
    expect(areasPeloNome('LED axila + virilha')).toEqual(['axilas', 'virilha']);
    expect(areasPeloNome('Laser PISOM')).toEqual(['rosto']);
  });

  it('alertas dependem do tipo de procedimento', () => {
    const f = ficha({ isotretinoina: null, acidos: 'retinoico' });
    expect(alertasDaFicha(f, ['led']).map(a => [a.k, a.nivel])).toEqual([['isotretinoina', 'evitar']]);
    expect(alertasDaFicha(f, ['laser']).find(a => a.k === 'acidos')).toMatchObject({ nivel: 'atencao', detalhe: 'retinoico' });
    expect(alertasDaFicha(f, ['outro']).find(a => a.k === 'isotretinoina')).toBeUndefined();
    expect(alertasDaFicha(null, ['led'])).toEqual([]);
  });

  it('fototipo alto e pelo claro pedem atenção na epilação', () => {
    const f = ficha({}, { fototipo: 5, peloCor: 'Loiro' });
    expect(alertasDaFicha(f, ['led']).map(a => a.k)).toEqual(['fototipo', 'pelo']);
    expect(alertasDaFicha(f, ['facial'])).toEqual([]);
  });

  it('plano: sessão atual, próxima data e atraso', () => {
    const s = situacaoPlano({ area: 'axilas', total: 8, intervaloDias: 30 }, ['2026-10-01', '2026-11-01'], '2026-12-16');
    expect(s).toMatchObject({ feitas: 2, proxima: '2026-12-01', atrasada: true, concluido: false });
    expect(situacaoPlano({ area: 'axilas', total: 2, intervaloDias: 30 }, ['2026-10-01', '2026-11-01'], '2026-12-16').concluido).toBe(true);
  });

  it('notas da pele: primeira e última de cada item', () => {
    const r = resumoEvolucaoPele([{ data: '2026-12-01', notas: { manchas: 2 } }, { data: '2026-10-01', notas: { manchas: 4, acne: 1 } }]);
    expect(r.find(x => x.k === 'manchas')).toMatchObject({ primeira: 4, ultima: 2 });
    expect(r.find(x => x.k === 'acne')).toMatchObject({ primeira: 1, ultima: 1 });
  });
});

describe('ficha e convite', () => {
  it('guarda só as perguntas conhecidas e o detalhe só no sim', () => {
    salvarFicha(db, ana, { ...ficha(), respostas: { alergia: { sim: true, detalhe: '  látex ' }, gestante: { sim: false, detalhe: 'x' }, inventada: { sim: true } } }, 'app', em(h(9)));
    const f = lerFicha(db, ana, em(h(9)))!;
    expect(f.respostas).toEqual({ alergia: { sim: true, detalhe: 'látex' }, gestante: { sim: false } });
    expect(f.conferida).toBe(true);
  });

  it('a cliente preenche pelo link: fica para conferir e o link para de valer', () => {
    const token = criarConvite(db, ana, em(h(9)));
    expect(paginaConvite(db, token, em(h(9)))).toEqual({ nome: 'Ana', estetica: expect.any(String) });
    responderConvite(db, token, ficha({ sol: null }), em(h(10)));
    const f = lerFicha(db, ana, em(h(10)))!;
    expect(f).toMatchObject({ origem: 'cliente', conferida: false });
    expect(() => responderConvite(db, token, ficha(), em(h(11)))).toThrow(/já foi enviada/);
    expect(() => paginaConvite(db, 'x'.repeat(24), em(h(9)))).toThrow(/inválido/);
  });

  it('o link vence em 14 dias', () => {
    const token = criarConvite(db, ana, em(h(9)));
    expect(() => paginaConvite(db, token, em(h(9)) + 15 * 86400000)).toThrow(/venceu/);
  });

  it('pelo agendamento público, só ganha convite quem ainda não tem ficha', () => {
    expect(conviteSeFaltarFicha(db, ana, em(h(9)))).toEqual(expect.any(String));
    salvarFicha(db, ana, ficha(), 'app', em(h(9)));
    expect(conviteSeFaltarFicha(db, ana, em(h(9)))).toBeNull();
  });
});

describe('sessão, plano, fotos e termos', () => {
  it('registra as áreas da sessão e conta sessões por área', () => {
    const a1 = atendimento([led], '2026-11-16');
    const a2 = atendimento([led], DIA);
    salvarRegistros(db, a1, [{ area: 'axilas', parametros: { energia: '18 J/cm²', passadas: 2 }, reacoes: ['nenhuma'], dor: 4, reducao: null, nota: null }], em(h(11), '2026-11-16'));
    salvarRegistros(db, a2, [{ area: 'axilas', parametros: { energia: '20 J/cm²' }, reacoes: ['vermelhidao'], dor: 3, reducao: 30, nota: ' ok ' }], em(h(11)));
    // regravar substitui (não duplica)
    salvarRegistros(db, a2, [{ area: 'axilas', parametros: { energia: '20 J/cm²' }, reacoes: ['vermelhidao'], dor: 2, reducao: 30, nota: 'ok' }], em(h(11)));
    const e = evolucaoDaCliente(db, ana, em(h(12)));
    expect(e.sessoesPorArea).toEqual([{ area: 'axilas', sessoes: 2, ultima: DIA }]);
    expect(e.registros[0]).toMatchObject({ dor: 2, reacoes: ['vermelhidao'], reducao: 30, nota: 'ok' });
    expect(e.registros[1].reacoes).toEqual([]);
    const s = saudeDoAtendimento(db, a2, em(h(12)));
    expect(s.ultimos.axilas.parametros).toMatchObject({ energia: '18 J/cm²', passadas: 2 });
  });

  it('plano conta as sessões feitas antes e as registradas depois', () => {
    const id = salvarPlano(db, { clienteId: ana, area: 'axilas', categoria: 'led', total: 8, intervaloDias: 30, feitasAntes: 3, meta: null }, em(h(8), '2026-12-01'));
    const a = atendimento([led], DIA);
    salvarRegistros(db, a, [{ area: 'axilas', parametros: null, reacoes: [], dor: null, reducao: null, nota: null }], em(h(11)));
    const p = evolucaoDaCliente(db, ana, em(h(12))).planos.find(x => x.id === id)!;
    expect(p).toMatchObject({ feitas: 4, total: 8, proxima: '2027-01-15' });
  });

  it('alertas do atendimento seguem o procedimento marcado', () => {
    salvarFicha(db, ana, ficha({ acidos: null }), 'app', em(h(8)));
    expect(saudeDoAtendimento(db, atendimento([led]), em(h(9))).alertas).toEqual([]);
    expect(saudeDoAtendimento(db, atendimento([pisom], DIA, h(14)), em(h(9))).alertas.map(a => a.k)).toEqual(['acidos']);
  });

  it('"mudou algo?" fica no atendimento', () => {
    const a = atendimento([led]);
    gravarChecagem(db, a, true, 'antibiótico', em(h(9)));
    expect(saudeDoAtendimento(db, a, em(h(9))).checagem).toMatchObject({ mudou: true, texto: 'antibiótico' });
  });

  it('foto só aceita JPEG e área conhecida; data vem do atendimento', () => {
    const a = atendimento([led], '2026-11-16');
    expect(() => salvarFoto(db, { clienteId: ana, atendimentoId: null, area: 'axilas', imagem: PNG, miniatura: JPEG, largura: 10, altura: 10 }, em(h(9)))).toThrow();
    expect(() => salvarFoto(db, { clienteId: ana, atendimentoId: null, area: 'joelho', imagem: JPEG, miniatura: JPEG, largura: 10, altura: 10 }, em(h(9)))).toThrow();
    salvarFoto(db, { clienteId: ana, atendimentoId: a, area: 'axilas', imagem: JPEG, miniatura: JPEG, largura: 10, altura: 10 }, em(h(9)));
    expect(evolucaoDaCliente(db, ana, em(h(9))).fotos[0]).toMatchObject({ area: 'axilas', data: '2026-11-16', atendimentoId: a });
  });

  it('termo guarda o texto com o nome; uso de imagem libera as fotos', () => {
    expect(() => assinarTermo(db, { clienteId: ana, modelo: 'imagem', assinatura: JPEG }, em(h(9)))).toThrow(/Assinatura/);
    assinarTermo(db, { clienteId: ana, modelo: 'imagem', assinatura: PNG }, em(h(9)));
    const e = evolucaoDaCliente(db, ana, em(h(9)));
    expect(e.autorizaImagem).toBe(true);
    expect((db.prepare('SELECT texto FROM termos').get() as { texto: string }).texto).toContain('Ana Paula Silva');
  });

  it('dois dias depois de um tratamento, lembra de perguntar como ficou', () => {
    const a = atendimento([led], '2026-12-14');
    iniciar(db, a, em(h(10), '2026-12-14'));
    finalizar(db, a, { valor: 7000, pagamento: 'pix' }, em(h(10, 20), '2026-12-14'));
    expect(perguntasPos(db, em(h(9))).map(p => p.atendimentoId)).toEqual([a]);
    expect(perguntasPos(db, em(h(9), '2026-12-15'))).toEqual([]);
  });

  it('notas da pele exigem pelo menos um item', () => {
    expect(() => salvarAvaliacao(db, { clienteId: ana, data: DIA, notas: {}, nota: null }, em(h(9)))).toThrow();
    salvarAvaliacao(db, { clienteId: ana, data: DIA, notas: { manchas: 3 }, nota: null }, em(h(9)));
    expect(evolucaoDaCliente(db, ana, em(h(9))).avaliacoes).toHaveLength(1);
  });
});

describe('banco de antes da evolução', () => {
  it('um banco na versão 3 ganha as tabelas novas e os tipos dos procedimentos, sem perder nada', () => {
    const velho = new Database(':memory:');
    velho.pragma('foreign_keys = ON');
    migrar(velho, MIGRACOES_MUNDO.slice(0, 3));
    expect(velho.pragma('user_version', { simple: true })).toBe(3);
    velho.prepare("INSERT INTO procedimentos (id, nome, preco, tempo_medio, ativo, criado_em, atualizado_em) VALUES ('a', 'LED buço', 1, 10, 1, 'x', 'x')").run();
    velho.prepare("INSERT INTO clientes (id, nome, nome_busca, criado_em, atualizado_em) VALUES ('c', 'Ana', 'ana', 'x', 'x')").run();
    migrar(velho, MIGRACOES_MUNDO);
    preencherCategorias(velho);
    expect(velho.pragma('user_version', { simple: true })).toBe(VERSAO_MUNDO);
    expect((velho.prepare("SELECT categoria FROM procedimentos WHERE id = 'a'").get() as { categoria: string }).categoria).toBe('led');
    expect((velho.prepare('SELECT COUNT(*) AS n FROM clientes').get() as { n: number }).n).toBe(1);
    expect((velho.prepare('SELECT COUNT(*) AS n FROM fichas').get() as { n: number }).n).toBe(0);
  });
});
