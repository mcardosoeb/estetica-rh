'use client';
/**
 * Google Agenda nos Ajustes: conectar, escolher a agenda, ver se está em dia, sincronizar agora,
 * trocar de agenda e desconectar. Na demonstração, só com uma conta de teste.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { pedir, useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { fraseDia, hh, paraLocal } from '@/lib/tempo';
import { plural } from '@/lib/texto';
import type { GoogleEstadoDTO } from '@/lib/tipos';

interface AgendasDTO {
  agendas: { id: string; nome: string; principal: boolean }[];
  atual: string | null;
}

const RETORNOS: Record<string, string> = {
  conectado: 'Google conectado.',
  cancelado: 'A conexão foi cancelada na tela do Google.',
  permissao: 'Faltou permitir o acesso à agenda. Conecte de novo e deixe as duas permissões marcadas.',
  google: 'O Google não respondeu. Tente de novo.',
  sem_google: 'O Google ainda não foi configurado no servidor.',
};

export function SecaoGoogle() {
  const { estado } = useApp();
  if (!estado) return null;
  return (
    <section className="secao" id="google">
      <h2 className="secao-titulo">Google Agenda</h2>
      <Suspense fallback={null}><Retorno /></Suspense>
      <Conteudo g={estado.google} demo={estado.mundo === 'demo'} logado={!!estado.usuario} />
    </section>
  );
}

/** Mensagem da volta do Google (?google=...), mostrada uma vez. */
function Retorno() {
  const params = useSearchParams();
  const router = useRouter();
  const [texto] = useState(() => RETORNOS[params.get('google') ?? ''] ?? null);
  const temParametro = params.has('google');
  useEffect(() => {
    if (temParametro) router.replace(window.location.pathname, { scroll: false });
  }, [temParametro, router]);
  return texto ? <p className="secao-texto google-retorno" role="status">{texto}</p> : null;
}

function Conteudo({ g, demo, logado }: { g: GoogleEstadoDTO; demo: boolean; logado: boolean }) {
  const [trocando, setTrocando] = useState(false);
  const [desconectando, setDesconectando] = useState(false);

  if (!g.configurado) {
    return <p className="secao-texto">O app ainda não tem as credenciais do Google. Quando elas forem cadastradas no servidor, aparece aqui o botão para conectar a agenda.</p>;
  }
  if (!g.conectado) {
    return (
      <>
        <p className="secao-texto">
          {demo
            ? 'Na demonstração, conecte só uma conta Google de teste. O que você marcar depois de conectar vai para a agenda dessa conta; os horários fictícios ficam só aqui.'
            : 'Conecte a agenda da clínica: o que for marcado aqui aparece no Google Agenda, e os compromissos de lá aparecem aqui.'}
        </p>
        {logado
          ? <a className="btn-primario" href="/api/google/conectar">Conectar Google Agenda</a>
          : <a className="btn-primario" href={demo ? '/api/entrar/google?para=demo' : '/api/entrar/google'}>Entrar para conectar</a>}
      </>
    );
  }
  if (g.estado === 'reconectar') {
    return (
      <>
        <p className="secao-texto erro-texto">A autorização do Google venceu ou foi retirada. Enquanto o projeto do Google estiver em modo de teste, isso acontece a cada 7 dias.</p>
        <p className="secao-texto">Nada foi perdido: o que mudou aqui vai para o Google assim que conectar de novo.</p>
        <a className="btn-primario" href="/api/google/conectar">Conectar de novo</a>
      </>
    );
  }
  if (!g.calendario || trocando) {
    return (
      <>
        <p className="secao-texto">Conectado como {g.email}.{g.erro ? ` ${g.erro}` : ''}</p>
        <EscolherAgenda trocando={!!g.calendario} onPronto={() => setTrocando(false)} />
        {g.calendario && <button className="link-btn" onClick={() => setTrocando(false)}>Voltar</button>}
      </>
    );
  }
  if (desconectando) return <Desconectar onVoltar={() => setDesconectando(false)} />;
  return (
    <>
      <p className="secao-texto">Agenda <strong>{g.calendario}</strong>, da conta {g.email}.{demo ? ' É a conta de teste: reiniciar a demonstração não apaga nada lá.' : ''}</p>
      <Situacao g={g} />
      <div className="chips-linha">
        <SincronizarAgora g={g} />
        <button className="btn-secundario" onClick={() => setTrocando(true)}>Trocar agenda</button>
        <button className="btn-secundario" onClick={() => setDesconectando(true)}>Desconectar</button>
      </div>
    </>
  );
}

function Situacao({ g }: { g: GoogleEstadoDTO }) {
  const { estado } = useApp();
  const linhas: { texto: string; erro?: boolean }[] = [];
  if (g.sincronizando) linhas.push({ texto: 'Sincronizando…' });
  else if (g.ultimaSync && estado) {
    const l = paraLocal(Date.parse(g.ultimaSync));
    linhas.push({ texto: `Em dia com o Google (${fraseDia(l.data, paraLocal(estado.agora).data)} às ${hh(l.min)}).` });
  }
  if (g.pendentes) linhas.push({ texto: `${g.pendentes} ${plural(g.pendentes, 'mudança esperando', 'mudanças esperando')} para ir ao Google.` });
  if (g.comErro) linhas.push({ texto: `${g.comErro} ${plural(g.comErro, 'atendimento não foi', 'atendimentos não foram')} para o Google. Toque em Sincronizar agora para tentar de novo.`, erro: true });
  return <>{linhas.map(l => <p key={l.texto} className={`secao-texto${l.erro ? ' erro-texto' : ''}`}>{l.texto}</p>)}</>;
}

function SincronizarAgora({ g }: { g: GoogleEstadoDTO }) {
  const { mudar, recarregarEstado, avisar } = useApp();
  const [indo, setIndo] = useState(false);
  const sincronizar = async () => {
    setIndo(true);
    const r = await mudar(() => pedir<{ resultado: { ok: boolean; erro: string | null } }>('/api/google/sincronizar', { metodo: 'POST', corpo: {} }));
    setIndo(false);
    await recarregarEstado();
    if (r && !r.resultado.ok) {
      avisar({ texto: r.resultado.erro === 'rede' ? 'O Google não respondeu. O app tenta de novo sozinho.' : 'Não deu para sincronizar agora. O app tenta de novo sozinho.', erro: true });
    }
  };
  return (
    <button className="btn-secundario" onClick={() => void sincronizar()} disabled={indo || g.sincronizando}>
      {indo || g.sincronizando ? 'Sincronizando…' : 'Sincronizar agora'}
    </button>
  );
}

function EscolherAgenda({ trocando, onPronto }: { trocando: boolean; onPronto: () => void }) {
  const { mudar, recarregarEstado, avisar } = useApp();
  const { dados, erro, recarregar } = useDados<AgendasDTO>('/api/google/agendas');
  const [escolhendo, setEscolhendo] = useState<string | null>(null);
  if (erro && !dados) {
    return (
      <>
        <p className="secao-texto erro-texto">{erro.message}</p>
        <button className="btn-secundario" onClick={() => void recarregar()}>Tentar de novo</button>
      </>
    );
  }
  if (!dados) return <p className="secao-texto">Buscando suas agendas…</p>;
  if (!dados.agendas.length) return <p className="secao-texto">Essa conta não tem nenhuma agenda própria. Crie uma no Google Agenda e volte aqui.</p>;
  const escolher = async (id: string) => {
    setEscolhendo(id);
    const r = await mudar(() => pedir('/api/google/agenda', { metodo: 'POST', corpo: { id } }));
    setEscolhendo(null);
    if (r) {
      await recarregarEstado();
      onPronto();
      avisar({ texto: trocando ? 'Agenda trocada. Os próximos atendimentos vão para lá.' : 'Pronto. A agenda está ligada ao app.' });
    }
  };
  return (
    <>
      <p className="secao-texto">
        {trocando
          ? 'Escolha a nova agenda. Os próximos atendimentos marcados pelo app vão para ela; os eventos que você criou no Google ficam onde estão.'
          : 'Em qual agenda os atendimentos devem aparecer?'}
      </p>
      <div className="lista-agendas" role="list">
        {dados.agendas.map(a => (
          <button key={a.id} role="listitem" className={`agenda-opcao${a.id === dados.atual ? ' atual' : ''}`} disabled={!!escolhendo || a.id === dados.atual} onClick={() => void escolher(a.id)}>
            <span>{a.nome}</span>
            <span className="agenda-opcao-sub">{a.id === dados.atual ? 'em uso' : escolhendo === a.id ? 'ligando…' : a.principal ? 'principal' : ''}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function Desconectar({ onVoltar }: { onVoltar: () => void }) {
  const { mudar, recarregarEstado, avisar } = useApp();
  const desconectar = async () => {
    const r = await mudar(() => pedir('/api/google/desconectar', { metodo: 'POST', corpo: {} }));
    if (r) {
      await recarregarEstado();
      avisar({ texto: 'Google desconectado. Nada foi apagado de lá.' });
    }
  };
  return (
    <>
      <p className="secao-texto">Desconectar? Nada é apagado do Google Agenda. Os horários marcados daqui em diante deixam de ir para lá, e os compromissos de lá deixam de aparecer aqui.</p>
      <div className="chips-linha">
        <button className="btn-secundario perigo" onClick={() => void desconectar()}>Desconectar</button>
        <button className="btn-secundario" onClick={onVoltar}>Voltar</button>
      </div>
    </>
  );
}
