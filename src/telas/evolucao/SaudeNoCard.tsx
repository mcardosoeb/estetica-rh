'use client';
/**
 * No card do atendimento: alertas da ficha para este procedimento, "mudou algo desde a última vez?",
 * e os atalhos da evolução (registrar sessão, foto, termo, cuidados pelo WhatsApp).
 */
import { useState } from 'react';
import { useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { acaoEvolucao } from '@/cliente/evolucao';
import { APP } from '@/lib/config';
import { MODELOS_TERMO, modeloDaCategoria, nomeArea, textoCuidados } from '@/lib/evolucao';
import { linkWhatsApp, primeiroNome } from '@/lib/texto';
import type { AtendimentoDTO, SaudeAtendimentoDTO } from '@/lib/tipos';
import { Alertas } from './Alertas';

export function SaudeNoCard({ a, hoje }: { a: AtendimentoDTO; hoje: string }) {
  const { abrir, mudar } = useApp();
  const { dados: s } = useDados<SaudeAtendimentoDTO>(`/api/atendimentos/${a.id}/saude`);
  const [mudouTexto, setMudouTexto] = useState<string | null>(null);
  if (!s) return null;
  const nome = primeiroNome(a.cliente);
  const voltar = { tipo: 'detalhe' as const, id: a.id };
  const ativo = a.status === 'marcado' || a.status === 'em_atendimento';
  const perguntar = ativo && !!s.ficha && a.data <= hoje && !s.checagem;
  const termoFalta = s.categorias.map(modeloDaCategoria).find(m => m && !s.termosAssinados.includes(m)) ?? null;
  const podeRegistrar = a.status !== 'cancelado' && a.status !== 'faltou' && a.data <= hoje;
  const whats = a.status === 'finalizado' ? linkWhatsApp(a.telefone, textoCuidados(nome, a.rotulo, s.cuidados, APP.marca)) : null;

  const checar = async (mudou: boolean, texto: string | null) => {
    if (await mudar(() => acaoEvolucao({ acao: 'checagem', atendimentoId: a.id, mudou, texto }))) setMudouTexto(null);
  };

  return (
    <div className="saude-card">
      {!s.ficha ? (
        <div className="saude-card-linha sem-ficha">
          <span>Sem ficha de saúde.</span>
          <button className="btn-texto" onClick={() => abrir({ tipo: 'ficha', clienteId: a.clienteId, voltar })}>Preencher</button>
        </div>
      ) : (
        <>
          <Alertas alertas={s.alertas} compacto />
          {!s.ficha.conferida && <p className="folha-nota">Ficha preenchida pela cliente, ainda não conferida.</p>}
          {s.ficha.vencida && <p className="folha-nota">Ficha com mais de 6 meses.</p>}
        </>
      )}

      {perguntar && mudouTexto === null && (
        <div className="checagem">
          <p className="checagem-pergunta" id={`chk-${a.id}`}>Mudou algo desde a última vez? Remédio novo, sol, gravidez.</p>
          <div className="sim-nao" role="group" aria-labelledby={`chk-${a.id}`}>
            <button onClick={() => void checar(false, null)}>Nada mudou</button>
            <button onClick={() => setMudouTexto('')}>Mudou</button>
          </div>
        </div>
      )}
      {mudouTexto !== null && (
        <div className="checagem">
          <label className="campo"><span>O que mudou?</span>
            <textarea rows={2} maxLength={300} autoFocus value={mudouTexto} onChange={e => setMudouTexto(e.target.value)} placeholder="Ex.: começou antibiótico na segunda" />
          </label>
          <div className="linha-botoes">
            <button className="btn-secundario" onClick={() => setMudouTexto(null)}>Voltar</button>
            <button className="btn-primario pequeno" onClick={() => void checar(true, mudouTexto)}>Salvar</button>
          </div>
        </div>
      )}
      {s.checagem && (
        <p className={`checagem-feita${s.checagem.mudou ? ' mudou' : ''}`}>
          {s.checagem.mudou ? `Mudou: ${s.checagem.texto ?? 'sem detalhe'}.` : 'Conferido: nada mudou desde a última vez.'}
          {s.checagem.mudou && <button className="btn-texto" onClick={() => abrir({ tipo: 'ficha', clienteId: a.clienteId, voltar })}>Atualizar ficha</button>}
        </p>
      )}

      {s.registros.length > 0 && <p className="saude-card-reg">Sessão registrada: {s.registros.map(r => nomeArea(r.area)).join(', ')}{s.fotos ? `, ${s.fotos} ${s.fotos === 1 ? 'foto' : 'fotos'}` : ''}.</p>}
      <div className="saude-card-acoes">
        {podeRegistrar && <button className="btn-secundario" onClick={() => abrir({ tipo: 'sessao', atendimentoId: a.id })}>{s.registros.length ? 'Editar sessão' : 'Registrar sessão'}</button>}
        {podeRegistrar && <button className="btn-secundario" onClick={() => abrir({ tipo: 'camera', clienteId: a.clienteId, atendimentoId: a.id, voltar })}>Tirar foto</button>}
        {termoFalta && ativo && <button className="btn-secundario" onClick={() => abrir({ tipo: 'termo', clienteId: a.clienteId, modelo: termoFalta, voltar })}>Assinar termo</button>}
        {whats && <a className="btn-secundario" href={whats} target="_blank" rel="noopener noreferrer">Cuidados no WhatsApp</a>}
      </div>
      {termoFalta && ativo && <p className="folha-nota">Falta: {MODELOS_TERMO.find(m => m.k === termoFalta)!.titulo.toLowerCase()}.</p>}
    </div>
  );
}
