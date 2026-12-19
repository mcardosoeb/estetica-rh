'use client';
import { useApp } from '@/cliente/app';

/** Aviso curto depois de uma ação, com Desfazer e o próximo passo. Some sozinho. */
export function AvisoFlutuante() {
  const { aviso, fecharAviso } = useApp();
  return (
    <div className="aviso-host" aria-live="polite">
      {aviso && (
        <div key={aviso.id} className={`aviso${aviso.erro ? ' erro' : ''}`} role={aviso.erro ? 'alert' : 'status'}>
          <p>{aviso.texto}</p>
          {(aviso.acoes?.length || aviso.erro) ? (
            <div className="aviso-acoes">
              {aviso.acoes?.map(a => (
                <button key={a.rotulo} className={`btn-aviso${a.forte ? ' forte' : ''}`} onClick={() => { fecharAviso(); a.fazer(); }}>{a.rotulo}</button>
              ))}
              {aviso.erro && !aviso.acoes?.length && <button className="btn-aviso" onClick={fecharAviso}>Ok</button>}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
