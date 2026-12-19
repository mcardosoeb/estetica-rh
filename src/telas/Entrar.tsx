'use client';
/** Entrada: dados reais só com a conta Google autorizada; a demonstração fica sempre à mão. */
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { pedir } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { Logo } from '@/componentes/Logo';
import { APP } from '@/lib/config';

export function TelaEntrar() {
  const { estado, erroEstado, recarregarEstado, mudar } = useApp();
  const router = useRouter();
  const verDemo = async () => {
    const r = await mudar(() => pedir('/api/mundo', { metodo: 'POST', corpo: { mundo: 'demo' } }));
    if (r) {
      await recarregarEstado();
      router.push('/');
    }
  };
  const fechadoSemLogin = erroEstado?.codigo === 'login' && !estado;
  // a demonstração com o Google conectado também pede login: depois de entrar, volta para ela
  const demoPedeLogin = fechadoSemLogin && erroEstado?.extra?.mundo === 'demo';
  return (
    <main className="entrar">
      <Logo tipo="completa" className="entrar-logo" />
      <h1>{APP.nome}</h1>
      <p className="entrar-texto">{demoPedeLogin ? 'Entre com a conta Google autorizada para ver a demonstração.' : 'Para ver a agenda de verdade, entre com a conta Google autorizada.'}</p>
      <a className="btn-primario largo" href={demoPedeLogin ? '/api/entrar/google?para=demo' : '/api/entrar/google'}>Entrar com Google</a>
      <Suspense fallback={null}><ErroDaEntrada /></Suspense>
      {fechadoSemLogin && erroEstado?.message && <p className="entrar-nota">{erroEstado.message}</p>}
      {!demoPedeLogin && <button className="btn-secundario largo" onClick={verDemo}>Ver a demonstração</button>}
    </main>
  );
}

const ERROS: Record<string, string> = {
  nao_autorizado: 'Essa conta Google não está autorizada. Entre com a conta da clínica.',
  cancelado: 'A entrada foi cancelada na tela do Google.',
  expirado: 'A entrada demorou demais ou começou em outro navegador. Tente de novo.',
  sem_google: 'O login com Google ainda não foi configurado no servidor.',
  google: 'O Google não respondeu. Tente de novo.',
  login_google: 'Para conectar o Google Agenda, entre primeiro com a conta autorizada.',
};

/** Motivo da volta do Google (?erro=...). */
function ErroDaEntrada() {
  const erro = useSearchParams().get('erro');
  const texto = erro ? ERROS[erro] : null;
  return texto ? <p className="entrar-nota erro-texto" role="alert">{texto}</p> : null;
}
