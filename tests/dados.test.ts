import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// a pasta de dados precisa existir antes de carregar os módulos do servidor (lida uma vez, ao carregar)
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'encaixe-dados-'));
process.env.DATA_DIR = PASTA;

type Dados = typeof import('@/servidor/dados');
type BancoMod = typeof import('@/servidor/banco');
type Acoes = typeof import('@/servidor/acoes');
let dados: Dados;
let banco: BancoMod;
let acoes: Acoes;

beforeAll(async () => {
  dados = await import('@/servidor/dados');
  banco = await import('@/servidor/banco');
  acoes = await import('@/servidor/acoes');
});

afterAll(() => {
  banco.fecharMundo('real');
  banco.fecharMundo('demo');
  fs.rmSync(PASTA, { recursive: true, force: true });
});

const AGORA = Date.parse('2026-12-15T18:00:00Z');

describe('planilhas', () => {
  it('CSV no jeito do Excel brasileiro, com aspas quando precisa', () => {
    const csv = dados.paraCsv([['Nome', 'Valor'], ['Ana; "Aninha"', '180,00'], [null, 3]]);
    expect(csv).toBe('\uFEFFNome;Valor\r\n"Ana; ""Aninha""";180,00\r\n;3\r\n');
  });

  it('atendimentos com data, horas, cliente, situação e valores; texto que vira fórmula é protegido', () => {
    const db = banco.bancoEmMemoria();
    const proc = acoes.salvarProcedimento(db, { nome: 'Limpeza de pele', preco: 18000, tempoMedio: 60 }, AGORA);
    const cli = acoes.criarCliente(db, '=HIPERLINK("x")', null, AGORA);
    const id = acoes.criarAtendimento(db, 'real', {
      id: '0123456789abcdef0123456789abcdef', clienteId: cli, procedimentos: [proc], data: '2026-12-15', inicio: 9 * 60, duracao: 60,
    }, Date.parse('2026-12-15T10:00:00Z')).atendimento!.id;
    acoes.iniciar(db, id, Date.parse('2026-12-15T12:00:00Z'));
    acoes.finalizar(db, id, { valor: 16000, pagamento: 'pix' }, Date.parse('2026-12-15T12:55:00Z'));
    const linhas = dados.planilha(db, 'atendimentos').replace('\uFEFF', '').trim().split('\r\n');
    expect(linhas[0]).toBe('Data;Início;Fim;Cliente;Procedimentos;Situação;Início real;Fim real;Preço (R$);Valor cobrado (R$);Pagamento;Pago em;Observação');
    expect(linhas[1]).toBe(`15/12/2026;09:00;10:00;"'=HIPERLINK(""x"")";Limpeza de pele;Finalizado;09:00;09:55;180,00;160,00;Pix;15/12/2026 09:55;`);
    expect(dados.planilha(db, 'clientes')).toContain("'=HIPERLINK");
    const despesas = dados.planilha(db, 'despesas');
    expect(despesas.startsWith('\uFEFF')).toBe(true); // BOM: o Excel abre os acentos certo
    expect(despesas.trim()).toBe('Data;Descrição;Valor (R$)');
  });
});

describe('cópia de segurança e restauração', () => {
  it('gera a cópia, confere e restaura nos dados reais, guardando o banco de antes', async () => {
    const real = banco.bancoDoMundo('real');
    acoes.criarCliente(real, 'Cliente da cópia', null, AGORA);
    const copia = await dados.gerarCopia('real');
    expect(copia.subarray(0, 15).toString('latin1')).toBe('SQLite format 3');

    acoes.criarCliente(banco.bancoDoMundo('real'), 'Cliente depois da cópia', null, AGORA);
    banco.gravarConfig(banco.bancoDoMundo('real'), 'google_sync_token', 'tok-9');
    const r = await dados.restaurarCopia('real', copia, AGORA);
    expect(r.guardada).toMatch(/^real-antes-de-restaurar-20261215-180000\.db$/);
    expect(fs.existsSync(path.join(PASTA, r.guardada))).toBe(true);

    const depois = banco.bancoDoMundo('real');
    const nomes = (depois.prepare('SELECT nome FROM clientes ORDER BY nome').all() as { nome: string }[]).map(c => c.nome);
    expect(nomes).toEqual(['Cliente da cópia']);
    expect(banco.lerConfig(depois, 'google_sync_token')).toBeNull(); // a próxima sincronização é completa
    expect(fs.readdirSync(PASTA).filter(f => f.startsWith('restaurar-'))).toEqual([]);
  });

  it('recusa arquivo que não é cópia, cópia da demonstração nos dados reais e restaurar na demonstração', async () => {
    await expect(dados.restaurarCopia('real', new Uint8Array(Buffer.from('não sou um banco'.repeat(64))), AGORA)).rejects.toThrow(/não é uma cópia/);

    const demo = banco.bancoDoMundo('demo');
    banco.gravarConfig(demo, 'demo_tipo', 'comum');
    const copiaDemo = await dados.gerarCopia('demo');
    await expect(dados.restaurarCopia('real', copiaDemo, AGORA)).rejects.toThrow(/demonstração/);
    await expect(dados.restaurarCopia('demo', copiaDemo, AGORA)).rejects.toThrow(/só existe nos dados reais/);

    // banco SQLite qualquer, sem as tabelas do app
    const outro = path.join(PASTA, 'outro.db');
    const Database = (await import('better-sqlite3')).default;
    const x = new Database(outro);
    x.exec('CREATE TABLE coisa (id INTEGER)');
    x.pragma('user_version = 1');
    x.close();
    await expect(dados.restaurarCopia('real', fs.readFileSync(outro), AGORA)).rejects.toThrow(/não é uma cópia/);

    // cópia de uma versão mais nova do app
    const nova = await dados.gerarCopia('real');
    const arquivo = path.join(PASTA, 'nova.db');
    fs.writeFileSync(arquivo, nova);
    const y = new Database(arquivo);
    y.pragma(`user_version = ${banco.VERSAO_MUNDO + 1}`);
    y.close();
    await expect(dados.restaurarCopia('real', fs.readFileSync(arquivo), AGORA)).rejects.toThrow(/versão mais nova/);
    expect(fs.readdirSync(PASTA).filter(f => f.startsWith('restaurar-'))).toEqual([]);
  });
});
