/**
 * Agendamento pela própria cliente (página pública /agendar).
 * Nada aqui mostra dados de clientes: só procedimentos, horários livres e o que a cliente acabou de marcar.
 * Cada mundo tem o seu link (/agendar = dados reais, /agendar/demo = demonstração) e eles nunca se misturam.
 */
import { APP } from '@/lib/config';
import { todosInicios } from '@/lib/horarios';
import { diasEntre, fraseDia, isoDe, msDe, paraLocal, rotuloDia, somarDias, type DataLocal } from '@/lib/tempo';
import { capitalizarNome, limparNome, rotuloProcedimentos } from '@/lib/texto';
import type { z } from 'zod';
import { criarAtendimento, criarCliente, ErroAgenda } from './acoes';
import { livresDe, listarProcedimentos } from './agenda';
import { gravarConfig, lerConfig, type Banco, type Mundo } from './banco';
import { conviteSeFaltarFicha } from './evolucao';
import { novoId } from './ids';
import { registrar } from './log';
import type { esquemaAgendarPublico, esquemaLinkAjustes } from './validacao';

export interface AjustesLink {
  ativo: boolean;
  /** Minutos de antecedência mínima para marcar. */
  antecedencia: number;
  /** Até quantos dias para a frente aparecem. */
  dias: number;
  whatsapp: string | null;
  endereco: string | null;
  ocultos: string[];
}

export function lerAjustesLink(db: Banco, mundo: Mundo): AjustesLink {
  const ativo = lerConfig(db, 'link_ativo');
  let ocultos: string[] = [];
  try { ocultos = JSON.parse(lerConfig(db, 'link_ocultos') ?? '[]'); } catch { ocultos = []; }
  return {
    // na demonstração vem ligado, para dar para experimentar; nos dados reais, ela liga quando quiser
    ativo: ativo == null ? mundo === 'demo' : ativo === '1',
    antecedencia: Number(lerConfig(db, 'link_antecedencia') ?? 120),
    dias: Number(lerConfig(db, 'link_dias') ?? 90),
    whatsapp: lerConfig(db, 'link_whatsapp'),
    endereco: lerConfig(db, 'link_endereco'),
    ocultos,
  };
}

export function gravarAjustesLink(db: Banco, a: z.infer<typeof esquemaLinkAjustes>): void {
  if (a.ativo !== undefined) gravarConfig(db, 'link_ativo', a.ativo ? '1' : '0');
  if (a.antecedencia !== undefined) gravarConfig(db, 'link_antecedencia', String(a.antecedencia));
  if (a.dias !== undefined) gravarConfig(db, 'link_dias', String(a.dias));
  if (a.whatsapp !== undefined) gravarConfig(db, 'link_whatsapp', a.whatsapp?.trim() || null);
  if (a.endereco !== undefined) gravarConfig(db, 'link_endereco', a.endereco?.trim() || null);
  if (a.ocultos !== undefined) gravarConfig(db, 'link_ocultos', JSON.stringify([...new Set(a.ocultos)]));
}

export interface PaginaPublicaDTO {
  ativo: boolean;
  nome: string;
  whatsapp: string | null;
  endereco: string | null;
  procedimentos: { id: string; nome: string; preco: number; tempo: number }[];
}

export function paginaPublica(db: Banco, mundo: Mundo, agoraMs: number): PaginaPublicaDTO {
  const a = lerAjustesLink(db, mundo);
  const procs = a.ativo
    ? listarProcedimentos(db, agoraMs).filter(p => p.ativo && !a.ocultos.includes(p.id)).map(p => ({ id: p.id, nome: p.nome, preco: p.preco, tempo: p.tempoMedio }))
    : [];
  return { ativo: a.ativo, nome: APP.marca, whatsapp: a.whatsapp, endereco: a.endereco, procedimentos: procs };
}

function procedimentosDoLink(db: Banco, mundo: Mundo, agoraMs: number, ids: string[]) {
  const pagina = paginaPublica(db, mundo, agoraMs);
  if (!pagina.ativo) throw new ErroAgenda('link_fechado', 'O agendamento online não está aberto agora.', 403);
  const escolhidos = ids.map(id => pagina.procedimentos.find(p => p.id === id));
  if (!escolhidos.length || escolhidos.some(p => !p) || new Set(ids).size !== ids.length) throw new ErroAgenda('procedimento', 'Escolha o procedimento de novo.');
  return escolhidos as PaginaPublicaDTO['procedimentos'];
}

export interface DiaPublicoDTO {
  data: DataLocal;
  rotulo: string;
  frase: string;
  inicios: number[];
}

/** Horários em que dá para começar, de 15 em 15 min, respeitando a antecedência e o expediente. */
function iniciosDoDia(db: Banco, data: DataLocal, agoraMs: number, duracao: number, antecedencia: number): number[] {
  const r = livresDe(db, data, agoraMs);
  if (!r.expediente) return [];
  const limite = agoraMs + antecedencia * 60000;
  const lim = paraLocal(limite);
  const dif = diasEntre(lim.data, data);
  if (dif < 0) return [];
  const minimo = dif === 0 ? lim.min : 0;
  const saida = new Set<number>();
  for (const bloco of todosInicios(r.livres, duracao)) {
    for (const i of bloco.inicios) if (i >= minimo && i % 15 === 0) saida.add(i);
  }
  return [...saida].sort((x, y) => x - y);
}

export function horariosPublicos(db: Banco, mundo: Mundo, agoraMs: number, ids: string[]): { duracao: number; hoje: string; ate: string; dias: DiaPublicoDTO[] } {
  const a = lerAjustesLink(db, mundo);
  const procs = procedimentosDoLink(db, mundo, agoraMs, ids);
  const duracao = procs.reduce((t, p) => t + p.tempo, 0);
  const hoje = paraLocal(agoraMs).data;
  const dias: DiaPublicoDTO[] = [];
  for (let i = 0; i <= a.dias; i++) {
    const data = somarDias(hoje, i);
    const inicios = iniciosDoDia(db, data, agoraMs, duracao, a.antecedencia);
    if (inicios.length) dias.push({ data, rotulo: rotuloDia(data, hoje), frase: fraseDia(data, hoje), inicios });
  }
  // hoje e ate: o calendário da página mostra o mês inteiro e apaga o que fica fora do prazo
  return { duracao, hoje, ate: somarDias(hoje, a.dias), dias };
}

/** Só dígitos, sem o 55 do país e sem o 0 da operadora: para achar a mesma cliente pelo telefone. */
export function digitosTelefone(tel: string): string {
  let d = tel.replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if ((d.length === 11 || d.length === 12) && d[0] === '0') d = d.slice(1);
  return d;
}

function acharCliente(db: Banco, digitos: string): string | null {
  const todas = db.prepare('SELECT id, telefone FROM clientes WHERE telefone IS NOT NULL').all() as { id: string; telefone: string }[];
  return todas.find(c => digitosTelefone(c.telefone) === digitos)?.id ?? null;
}

const MAX_FUTUROS_POR_TELEFONE = 3;

export interface AgendadoDTO {
  data: DataLocal;
  frase: string;
  /** Link (token) para a cliente preencher a ficha de saúde, quando ainda não tem. */
  ficha?: string | null;
  inicio: number;
  fim: number;
  procedimentos: string[];
  nome: string;
}

export function agendarPublico(db: Banco, mundo: Mundo, agoraMs: number, e: z.infer<typeof esquemaAgendarPublico>): AgendadoDTO {
  if (e.site) throw new ErroAgenda('entrada', 'Confira os dados enviados.');
  const procs = procedimentosDoLink(db, mundo, agoraMs, e.procedimentos);
  const digitos = digitosTelefone(e.telefone);
  if (digitos.length !== 10 && digitos.length !== 11) throw new ErroAgenda('telefone', 'Escreva o WhatsApp com DDD, por exemplo (44) 99999-0000.');
  const nome = capitalizarNome(limparNome(e.nome));
  if (nome.length < 2) throw new ErroAgenda('nome', 'Escreva seu nome.');
  const a = lerAjustesLink(db, mundo);
  const duracao = procs.reduce((t, p) => t + p.tempo, 0);
  // o horário ainda está livre? (alguém pode ter marcado enquanto ela escolhia)
  const hoje = paraLocal(agoraMs).data;
  const dif = diasEntre(hoje, e.data);
  if (dif < 0 || dif > a.dias || !iniciosDoDia(db, e.data, agoraMs, duracao, a.antecedencia).includes(e.inicio)) {
    throw new ErroAgenda('horario_ocupado', 'Esse horário acabou de ser ocupado. Escolha outro.', 409);
  }
  const id = novoId();
  const r = db.transaction(() => {
    let clienteId = acharCliente(db, digitos);
    if (clienteId) {
      const futuros = db.prepare("SELECT COUNT(*) AS n FROM atendimentos WHERE cliente_id = ? AND origem = 'link' AND status = 'marcado' AND inicio > ?").get(clienteId, isoDe(agoraMs)) as { n: number };
      if (futuros.n >= MAX_FUTUROS_POR_TELEFONE) throw new ErroAgenda('limite', 'Você já tem horários marcados. Para marcar mais, fale com a Rafaela pelo WhatsApp.', 429);
    } else {
      const tel = digitos.length === 11 ? `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}` : `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
      clienteId = criarCliente(db, nome, tel, agoraMs);
    }
    const criado = criarAtendimento(db, mundo, {
      id, clienteId, procedimentos: procs.map(p => p.id), data: e.data, inicio: e.inicio, duracao,
      observacao: e.observacao ? `Pelo link: ${e.observacao}` : null,
    }, agoraMs);
    if (!criado.atendimento || criado.conflitos.length) throw new ErroAgenda('horario_ocupado', 'Esse horário acabou de ser ocupado. Escolha outro.', 409);
    db.prepare("UPDATE atendimentos SET origem = 'link', visto = 0 WHERE id = ?").run(id);
    // cliente sem ficha de saúde: já ganha o link para preencher antes de vir
    return { ...criado.atendimento, convite: conviteSeFaltarFicha(db, clienteId, agoraMs) };
  })();
  registrar('link:agendado', { mundo, procedimentos: procs.length, duracao });
  return { data: r.data, frase: fraseDia(r.data, hoje), inicio: r.inicio, fim: r.fim, procedimentos: procs.map(p => p.nome), nome: nome.split(' ')[0], ficha: r.convite };
}

/** Marcados pelo link que ela ainda não viu (aparecem em Hoje). */
export interface NovoPeloLinkDTO { id: string; cliente: string; data: DataLocal; inicio: number; rotulo: string; procedimentos: string; marcadoEm: string }

export function novosPeloLink(db: Banco, agoraMs: number): NovoPeloLinkDTO[] {
  const hoje = paraLocal(agoraMs).data;
  const linhas = db.prepare(`SELECT a.id, c.nome AS cliente, a.inicio, a.criado_em,
      (SELECT group_concat(p.nome, '|') FROM atendimento_procedimentos ap JOIN procedimentos p ON p.id = ap.procedimento_id WHERE ap.atendimento_id = a.id ORDER BY ap.ordem) AS procs
    FROM atendimentos a JOIN clientes c ON c.id = a.cliente_id
    WHERE a.origem = 'link' AND a.visto = 0 AND a.status != 'cancelado' ORDER BY a.criado_em DESC LIMIT 20`).all() as { id: string; cliente: string; inicio: string; criado_em: string; procs: string | null }[];
  return linhas.map(l => {
    const t = paraLocal(msDe(l.inicio));
    return {
      id: l.id, cliente: l.cliente, data: t.data, inicio: Math.round(t.min), rotulo: rotuloDia(t.data, hoje),
      procedimentos: rotuloProcedimentos((l.procs ?? '').split('|').filter(Boolean)), marcadoEm: l.criado_em,
    };
  });
}

export function marcarVistos(db: Banco, ids?: string[]): void {
  if (ids?.length) {
    const st = db.prepare('UPDATE atendimentos SET visto = 1 WHERE id = ?');
    for (const id of ids) st.run(id);
  } else db.prepare("UPDATE atendimentos SET visto = 1 WHERE origem = 'link' AND visto = 0").run();
}
