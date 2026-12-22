/**
 * Evolução fictícia da demonstração: fichas de saúde (algumas com alertas), sessões registradas com parâmetros,
 * planos, notas da pele, termos e fotos (texturas abstratas geradas, nenhuma pessoa real).
 */
import fs from 'node:fs';
import path from 'node:path';
import { areasPeloNome, type Respostas } from '@/lib/evolucao';
import { isoDe, msDe, paraLocal, somarDias, type DataLocal } from '@/lib/tempo';
import type { Banco } from '../banco';

const PASTA = path.join(process.cwd(), 'src', 'servidor', 'demo', 'fotos');
function arquivo(nome: string): Buffer | null {
  try { return fs.readFileSync(path.join(PASTA, nome)); } catch { return null; }
}

type R = { r: () => number; int: (a: number, b: number) => number; pick: <T>(xs: T[]) => T; chance: (p: number) => boolean; hex: () => string };

const nao = (k: string[]): Respostas => Object.fromEntries(k.map(x => [x, { sim: false }]));
const TODAS = ['gestante', 'amamentando', 'isotretinoina', 'acidos', 'fotossensibilizante', 'medicamentos', 'anticoagulante', 'alergia', 'sol', 'herpes', 'queloide', 'manchas_escurecem', 'lesao', 'doenca_pele', 'cancer', 'diabetes', 'epilepsia', 'hormonal', 'metal', 'cirurgia'];

export function gerarEvolucaoDemo(db: Banco, r: R, cliId: Record<string, string>, agoraMs: number): void {
  const hoje = paraLocal(agoraMs).data;
  const quando = (dias: number) => isoDe(agoraMs - dias * 86400000);
  const ficha = (k: string, sims: Record<string, string | null>, fototipo: number, pele: string, pelo: [string, string] | null, origem: 'app' | 'cliente' = 'app', dias = 40) => {
    const id = cliId[k];
    if (!id) return;
    const respostas = nao(TODAS);
    for (const [q, det] of Object.entries(sims)) respostas[q] = det ? { sim: true, detalhe: det } : { sim: true };
    db.prepare(`INSERT OR REPLACE INTO fichas (cliente_id, respostas, fototipo, tipo_pele, pelo_cor, pelo_espessura, origem, conferida, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, JSON.stringify(respostas), fototipo, pele, pelo?.[0] ?? null, pelo?.[1] ?? null, origem, origem === 'app' ? 1 : 0, quando(dias));
  };
  ficha('ana', {}, 3, 'Mista', ['Castanho escuro', 'Médio']);
  ficha('gabriela', { hormonal: 'Ovário policístico' }, 3, 'Oleosa', ['Preto', 'Grosso']);
  ficha('luana', { acidos: 'Ácido glicólico à noite' }, 4, 'Mista', null);
  ficha('fernanda', { fotossensibilizante: 'Doxiciclina, começou há 5 dias', alergia: 'Lidocaína' }, 3, 'Sensível', null);
  ficha('carla', {}, 2, 'Oleosa', null);
  ficha('patricia', { herpes: null }, 3, 'Seca', null);
  ficha('bruna', {}, 5, 'Normal', ['Preto', 'Grosso']);
  ficha('camila', { sol: null }, 3, 'Mista', null);
  ficha('roberta', { medicamentos: 'Anticoncepcional' }, 3, 'Normal', ['Castanho escuro', 'Médio'], 'cliente', 3);
  ficha('leticia', {}, 2, 'Seca', ['Loiro', 'Fino'], 'app', 220);
  ficha('tatiane', {}, 4, 'Normal', ['Preto', 'Médio']);
  ficha('aline', {}, 3, 'Normal', ['Castanho escuro', 'Grosso']);

  // sessões registradas: todos os atendimentos finalizados de quem tem ficha e faz LED, PISOM ou facial
  const linhas = db.prepare(`SELECT a.id, a.cliente_id, a.inicio,
      (SELECT json_group_array(json_object('nome', p.nome, 'categoria', p.categoria)) FROM atendimento_procedimentos ap JOIN procedimentos p ON p.id = ap.procedimento_id WHERE ap.atendimento_id = a.id) AS procs
    FROM atendimentos a WHERE a.status = 'finalizado' AND a.cliente_id IN (SELECT cliente_id FROM fichas) ORDER BY a.inicio`).all() as { id: string; cliente_id: string; inicio: string; procs: string }[];
  const contagem = new Map<string, number>();
  const ultimaData = new Map<string, number>();
  const ins = db.prepare(`INSERT OR IGNORE INTO registros (id, atendimento_id, cliente_id, area, parametros, reacoes, dor, reducao, nota, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const l of linhas) {
    const procs = JSON.parse(l.procs) as { nome: string; categoria: string }[];
    for (const p of procs) {
      if (p.categoria === 'outro') continue;
      for (const area of areasPeloNome(p.nome)) {
        const chave = `${l.cliente_id}:${area}`;
        // uma sessão por área a cada 3 semanas, no mínimo (como seria de verdade)
        const quandoMs = msDe(l.inicio);
        if (quandoMs - (ultimaData.get(chave) ?? 0) < 21 * 86400000) continue;
        ultimaData.set(chave, quandoMs);
        const n = (contagem.get(chave) ?? 0) + 1;
        contagem.set(chave, n);
        const led = p.categoria === 'led';
        const parametros = led
          ? { energia: `${16 + Math.min(n, 4)} J/cm²`, ponteira: area === 'buco' ? '6 mm' : '12 mm', passadas: 2, outros: null }
          : p.categoria === 'laser' ? { energia: `${30 + n * 5} mJ`, ponteira: 'Thulium 1927', passadas: 3, outros: 'densidade 10%' } : null;
        const reacoes = led ? (r.chance(0.3) ? ['vermelhidao'] : []) : p.categoria === 'laser' ? ['vermelhidao', ...(r.chance(0.4) ? ['inchaco'] : [])] : (r.chance(0.3) ? ['vermelhidao'] : []);
        ins.run(r.hex(), l.id, l.cliente_id, area, parametros ? JSON.stringify(parametros) : null, JSON.stringify(reacoes),
          led ? Math.max(1, 6 - n + r.int(-1, 1)) : r.int(2, 5), led ? Math.min(90, (n - 1) * 15) || null : null, null, l.inicio);
      }
    }
  }

  // planos
  const plano = (k: string, area: string, categoria: string, total: number, intervalo: number, dias: number, meta: string | null) => {
    if (!cliId[k]) return;
    db.prepare('INSERT INTO planos (id, cliente_id, area, categoria, total, intervalo, feitas_antes, meta, ativo, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)')
      .run(r.hex(), cliId[k], area, categoria, total, intervalo, 1, meta, quando(dias));
  };
  plano('ana', 'axilas', 'led', 10, 30, 70, '90% menos pelos');
  plano('ana', 'buco', 'led', 10, 30, 70, null);
  plano('gabriela', 'virilha', 'led', 10, 30, 75, null);
  plano('luana', 'rosto', 'laser', 6, 30, 80, 'Clarear as manchas da bochecha');
  plano('fernanda', 'rosto', 'laser', 6, 30, 70, null);

  // notas da pele (Luana e Carla), da mais antiga para a mais nova
  const avaliar = (k: string, pontos: [number, Record<string, number>][]) => {
    if (!cliId[k]) return;
    for (const [dias, notas] of pontos) {
      const data: DataLocal = somarDias(hoje, -dias);
      db.prepare('INSERT INTO avaliacoes (id, cliente_id, data, notas, nota, criado_em) VALUES (?, ?, ?, ?, ?, ?)').run(r.hex(), cliId[k], data, JSON.stringify(notas), null, quando(dias));
    }
  };
  avaliar('luana', [[85, { manchas: 4, poros: 3, linhas: 2, oleosidade: 3 }], [55, { manchas: 3, poros: 3, linhas: 2, oleosidade: 2 }], [25, { manchas: 2, poros: 2, linhas: 2, oleosidade: 2 }]]);
  avaliar('carla', [[60, { acne: 4, oleosidade: 4, poros: 3 }], [16, { acne: 2, oleosidade: 3, poros: 3 }]]);

  // termos assinados
  const assinatura = arquivo('assinatura.png');
  if (assinatura) {
    const termo = (k: string, modelo: string, titulo: string, dias: number) => {
      if (!cliId[k]) return;
      const nome = (db.prepare('SELECT nome FROM clientes WHERE id = ?').get(cliId[k]) as { nome: string }).nome;
      db.prepare('INSERT INTO termos (id, cliente_id, modelo, titulo, texto, assinatura, assinado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(r.hex(), cliId[k], modelo, titulo, `Termo fictício da demonstração, assinado por ${nome}.`, assinatura, quando(dias));
    };
    termo('ana', 'led', 'Termo de consentimento: epilação', 80);
    termo('luana', 'laser', 'Termo de consentimento: laser', 85);
    termo('luana', 'imagem', 'Autorização de uso de imagem', 85);
    termo('gabriela', 'led', 'Termo de consentimento: epilação', 75);
  }

  // fotos: rosto da Luana (3 datas) e axila da Ana (2 datas), ligadas às sessões quando houver
  const foto = (k: string, area: string, nome: string, alvoDias: number) => {
    const b = arquivo(nome);
    if (!b || !cliId[k]) return;
    const at = db.prepare(`SELECT a.id, a.inicio FROM atendimentos a WHERE a.cliente_id = ? AND a.status = 'finalizado' ORDER BY abs(julianday(a.inicio) - julianday(?)) LIMIT 1`).get(cliId[k], quando(alvoDias)) as { id: string; inicio: string } | undefined;
    const data = at ? paraLocal(msDe(at.inicio)).data : somarDias(hoje, -alvoDias);
    db.prepare('INSERT INTO fotos (id, cliente_id, atendimento_id, area, data, tirada_em, largura, altura, imagem, miniatura) VALUES (?, ?, ?, ?, ?, ?, 600, 800, ?, ?)')
      .run(r.hex(), cliId[k], at?.id ?? null, area, data, at?.inicio ?? quando(alvoDias), b, b);
  };
  foto('luana', 'rosto', 'rosto-1.jpg', 85);
  foto('luana', 'rosto', 'rosto-2.jpg', 55);
  foto('luana', 'rosto', 'rosto-3.jpg', 25);
  foto('ana', 'axilas', 'axila-1.jpg', 60);
  foto('ana', 'axilas', 'axila-2.jpg', 15);
}
