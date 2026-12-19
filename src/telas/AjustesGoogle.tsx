'use client';
/** Google Agenda nos Ajustes (a integração completa chega na etapa 4). */
import { useApp } from '@/cliente/app';

export function SecaoGoogle() {
  const { estado } = useApp();
  if (!estado) return null;
  const g = estado.google;
  return (
    <section className="secao" id="google">
      <h2 className="secao-titulo">Google Agenda</h2>
      {!g.configurado ? (
        <p className="secao-texto">O app ainda não tem as credenciais do Google. Quando elas forem cadastradas no servidor, aparece aqui o botão para conectar a agenda.</p>
      ) : (
        <p className="secao-texto">{g.conectado ? `Conectado${g.email ? ` como ${g.email}` : ''}.` : 'Não conectado.'}</p>
      )}
    </section>
  );
}
