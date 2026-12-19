'use client';
/** Entrada: dados reais só com a conta Google autorizada; a demonstração fica sempre à mão. */
import { useRouter } from 'next/navigation';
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
  return (
    <main className="entrar">
      <Logo tipo="completa" className="entrar-logo" />
      <h1>{APP.nome}</h1>
      <p className="entrar-texto">Para ver a agenda de verdade, entre com a conta Google autorizada.</p>
      <a className="btn-primario largo" href="/api/entrar/google">Entrar com Google</a>
      {fechadoSemLogin && erroEstado?.message && <p className="entrar-nota">{erroEstado.message}</p>}
      <button className="btn-secundario largo" onClick={verDemo}>Ver a demonstração</button>
    </main>
  );
}
