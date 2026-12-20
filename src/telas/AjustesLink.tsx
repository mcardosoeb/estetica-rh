'use client';
/** Ajustes do link de agendamento: ligar, copiar o link, antecedência, até quando, contato e procedimentos que aparecem. */
import { useState, useSyncExternalStore } from 'react';
import { pedir, useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import type { ProcedimentoDTO } from '@/lib/tipos';
import { Icone } from '@/componentes/Icone';

interface AjustesLink {
  ativo: boolean;
  antecedencia: number;
  dias: number;
  whatsapp: string | null;
  endereco: string | null;
  ocultos: string[];
}

const ANTECEDENCIAS: [number, string][] = [[60, '1 h'], [120, '2 h'], [240, '4 h'], [1440, '1 dia']];
const PRAZOS = [30, 60, 90];

export function SecaoLink() {
  const { estado, mudar, avisar } = useApp();
  const { dados, recarregar } = useDados<AjustesLink>('/api/link');
  const { dados: procs } = useDados<{ procedimentos: ProcedimentoDTO[] }>('/api/procedimentos?todos=1');
  const origem = useSyncExternalStore(() => () => undefined, () => window.location.origin, () => '');
  const url = `${origem}/agendar${estado?.mundo === 'demo' ? '/demo' : ''}`;

  if (!dados || !estado) return null;

  const salvar = async (campos: Partial<AjustesLink>, texto?: string) => {
    const r = await mudar(() => pedir('/api/link', { metodo: 'PATCH', corpo: campos }));
    if (r) { await recarregar(); if (texto) avisar({ texto }); }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url);
      avisar({ texto: 'Link copiado. É só colar no WhatsApp ou no Instagram.' });
    } catch {
      avisar({ texto: 'Não deu para copiar. Segure o link para copiar.', erro: true });
    }
  };

  const ativos = procs?.procedimentos.filter(p => p.ativo) ?? [];

  return (
    <section className="secao" id="link">
      <h2 className="secao-titulo">Agendamento pela cliente</h2>
      <p className="secao-texto">
        Um link para as clientes marcarem sozinhas, nos horários livres. O horário entra direto na agenda
        {estado.google.conectado ? ' e no Google Agenda' : ''}, e aparece em Hoje como novo.
      </p>
      <label className="caixa">
        <input type="checkbox" checked={dados.ativo} onChange={e => void salvar({ ativo: e.target.checked }, e.target.checked ? 'Link de agendamento aberto.' : 'Link de agendamento fechado.')} />
        <span>Link aberto para as clientes</span>
      </label>

      <div className="link-caixa">
        <a href={url} target="_blank" rel="noopener noreferrer" className="link-url">{url.replace(/^https?:\/\//, '')}</a>
        <div className="chips-linha">
          <button className="btn-secundario" onClick={() => void copiar()}><Icone nome="copiar" /><span>Copiar link</span></button>
          <a className="btn-secundario" href={url} target="_blank" rel="noopener noreferrer">Ver como a cliente vê</a>
        </div>
        {estado.mundo === 'demo' && <p className="campo-dica">Este é o link da demonstração: marca na agenda fictícia. O da agenda real é o mesmo endereço sem o /demo.</p>}
      </div>

      <p className="pergunta">Antecedência mínima para marcar</p>
      <div className="chips-linha">
        {ANTECEDENCIAS.map(([m, r]) => (
          <button key={m} className={`chip${dados.antecedencia === m ? ' ligado' : ''}`} aria-pressed={dados.antecedencia === m} onClick={() => void salvar({ antecedencia: m })}>{r}</button>
        ))}
      </div>
      <p className="pergunta">Mostrar horários até</p>
      <div className="chips-linha">
        {PRAZOS.map(d => (
          <button key={d} className={`chip${dados.dias === d ? ' ligado' : ''}`} aria-pressed={dados.dias === d} onClick={() => void salvar({ dias: d })}>{d} dias</button>
        ))}
      </div>

      <p className="pergunta">Procedimentos que aparecem no link</p>
      <ul className="lista-simples">
        {ativos.map(p => {
          const visivel = !dados.ocultos.includes(p.id);
          return (
            <li key={p.id}>
              <label className="caixa">
                <input type="checkbox" checked={visivel} onChange={() => void salvar({ ocultos: visivel ? [...dados.ocultos, p.id] : dados.ocultos.filter(x => x !== p.id) })} />
                <span>{p.nome}</span>
              </label>
            </li>
          );
        })}
      </ul>

      <FormContato key={`${dados.whatsapp}|${dados.endereco}`} salvo={dados} onSalvar={c => salvar(c, 'Contato salvo.')} />
    </section>
  );
}

function FormContato({ salvo, onSalvar }: { salvo: AjustesLink; onSalvar: (c: Partial<AjustesLink>) => Promise<void> }) {
  const [whatsapp, setWhatsapp] = useState(salvo.whatsapp ?? '');
  const [endereco, setEndereco] = useState(salvo.endereco ?? '');
  const mudou = whatsapp !== (salvo.whatsapp ?? '') || endereco !== (salvo.endereco ?? '');
  return (
    <>
      <label className="campo">
        WhatsApp da clínica (aparece para a cliente falar com você)
        <input value={whatsapp} onChange={e => setWhatsapp(e.target.value)} inputMode="tel" placeholder="(44) 99999-0000" maxLength={30} />
      </label>
      <label className="campo">
        Endereço (opcional)
        <input value={endereco} onChange={e => setEndereco(e.target.value)} maxLength={160} />
      </label>
      {mudou && (
        <div className="linha-botoes">
          <button className="btn-primario pequeno" onClick={() => void onSalvar({ whatsapp: whatsapp || null, endereco: endereco || null })}>Salvar contato</button>
        </div>
      )}
    </>
  );
}
