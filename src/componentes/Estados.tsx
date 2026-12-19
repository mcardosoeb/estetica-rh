'use client';
/** Estados de carregando, erro e sem internet, com texto que diz o que fazer. */
import type { ErroApi } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { hh, paraLocal } from '@/lib/tempo';

export function Carregando({ texto = 'Carregando a agenda…' }: { texto?: string }) {
  return (
    <div className="estado-tela" role="status">
      <span className="carregando-barra" aria-hidden="true" />
      <p>{texto}</p>
    </div>
  );
}

export function ErroTela({ erro, onTentar }: { erro: ErroApi; onTentar: () => void }) {
  const semRede = erro.codigo === 'sem_rede';
  return (
    <div className="estado-tela" role="alert">
      <p className="estado-titulo">{semRede ? 'Sem internet.' : 'Não foi possível carregar.'}</p>
      <p>{semRede ? 'Ainda não há uma agenda salva neste aparelho. Conecte-se e tente de novo.' : erro.message}</p>
      <button className="btn-secundario" onClick={onTentar}>Tentar de novo</button>
    </div>
  );
}

export function AvisoSemInternet({ quando }: { quando: number | null }) {
  const { deslocamento } = useApp();
  // no relógio do app (a demonstração pode estar com horário simulado)
  const hora = quando ? hh(paraLocal(quando + deslocamento).min) : null;
  return (
    <p className="sem-internet" role="status">
      Sem internet. {hora ? `Mostrando a agenda salva às ${hora}.` : 'Mostrando a última agenda salva.'} Para marcar ou mudar, precisa de conexão.
    </p>
  );
}
