'use client';
/** O que ficou para trás: atendimentos de dias anteriores sem finalizar e pagamentos a receber. */
import { useAcoes } from '@/cliente/acoes';
import { useDados } from '@/cliente/api';
import { useAgora, useApp } from '@/cliente/app';
import { reais } from '@/lib/dinheiro';
import { fraseDia, hh, paraLocal } from '@/lib/tempo';
import { maiuscula } from '@/lib/texto';
import type { AtendimentoDTO } from '@/lib/tipos';
import { Carregando } from '@/componentes/Estados';
import { Folha } from '@/componentes/Folha';

export interface PendentesDTO {
  semFinalizar: AtendimentoDTO[];
  aReceber: AtendimentoDTO[];
}

export function FolhaPendentes() {
  const { fechar, abrir } = useApp();
  const agora = useAgora(60000);
  const hoje = paraLocal(agora).data;
  const { dados } = useDados<PendentesDTO>('/api/pendentes');
  const acoes = useAcoes();
  const quando = (a: AtendimentoDTO) => `${maiuscula(fraseDia(a.data, hoje))}, ${hh(a.inicio)}`;

  if (!dados) return <Folha titulo="Pendentes" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;
  const total = dados.aReceber.reduce((t, a) => t + (a.valor ?? a.preco), 0);
  const nada = !dados.semFinalizar.length && !dados.aReceber.length;

  return (
    <Folha titulo="Pendentes" onFechar={fechar} classe="folha-pendentes">
      {nada && <p className="folha-nota">Nada pendente. Tudo finalizado e recebido.</p>}
      {dados.semFinalizar.length > 0 && (
        <section className="pendentes-grupo" aria-labelledby="sem-finalizar">
          <h3 id="sem-finalizar" className="pendentes-titulo">Ficaram sem finalizar</h3>
          <ul className="pendentes-lista">
            {dados.semFinalizar.map(a => (
              <li key={a.id} className="pendente">
                <div className="pendente-texto">
                  <span className="pendente-nome">{a.cliente}</span>
                  <span className="pendente-sub">{quando(a)}, {a.rotulo}</span>
                </div>
                <div className="pendente-acoes">
                  <button className="btn-secundario" onClick={() => void acoes.faltou(a, { fecharFolha: false })}>Faltou</button>
                  <button className="btn-primario" onClick={() => abrir({ tipo: 'finalizar', id: a.id })}>Finalizar</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dados.aReceber.length > 0 && (
        <section className="pendentes-grupo" aria-labelledby="a-receber">
          <h3 id="a-receber" className="pendentes-titulo">A receber, {reais(total)}</h3>
          <ul className="pendentes-lista">
            {dados.aReceber.map(a => (
              <li key={a.id} className="pendente">
                <div className="pendente-texto">
                  <span className="pendente-nome">{a.cliente}</span>
                  <span className="pendente-sub">{quando(a)}, {a.rotulo}</span>
                </div>
                <span className="pendente-valor">{reais(a.valor ?? a.preco)}</span>
                <div className="pendente-acoes pagamentos" role="group" aria-label={`Como ${a.cliente.split(' ')[0]} pagou`}>
                  <button className="chip" onClick={() => void acoes.receber(a, 'pix')}>Pix</button>
                  <button className="chip" onClick={() => void acoes.receber(a, 'dinheiro')}>Dinheiro</button>
                  <button className="chip" onClick={() => void acoes.receber(a, 'cartao')}>Cartão</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Folha>
  );
}
