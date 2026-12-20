'use client';
/** Dados: planilhas para abrir no Excel ou no Google Planilhas, cópia de segurança e restauração (só nos dados reais). */
import { useRef, useState } from 'react';
import { limparCache } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { Icone } from '@/componentes/Icone';

const PLANILHAS = [
  { tipo: 'atendimentos', nome: 'Atendimentos' },
  { tipo: 'clientes', nome: 'Clientes' },
  { tipo: 'despesas', nome: 'Despesas' },
] as const;

export function SecaoDados() {
  const { estado, avisar } = useApp();
  const demo = estado?.mundo === 'demo';
  // sem internet o navegador mostraria uma página de erro: avisa antes
  const baixar = (e: React.MouseEvent) => {
    if (!navigator.onLine) {
      e.preventDefault();
      avisar({ texto: 'Sem internet. Para baixar, precisa de conexão.', erro: true });
    }
  };
  return (
    <section className="secao" id="dados">
      <h2 className="secao-titulo">Dados</h2>
      <p className="secao-texto">
        Planilhas para abrir no Excel ou no Google Planilhas.
        {demo && ' Na demonstração, elas e a cópia têm só os dados fictícios.'}
      </p>
      <div className="dados-baixar">
        {PLANILHAS.map(p => (
          <a key={p.tipo} className="btn-secundario" href={`/api/dados/exportar?tipo=${p.tipo}`} download onClick={baixar}>
            <Icone nome="baixar" /><span>{p.nome}</span>
          </a>
        ))}
      </div>

      <h3 className="secao-subtitulo">Cópia de segurança</h3>
      <p className="secao-texto">
        Um arquivo com tudo: clientes, atendimentos, procedimentos, despesas e ajustes. Guarde de vez em quando num lugar fora
        do aparelho, como o e-mail ou o Google Drive.
      </p>
      <a className="btn-secundario" href="/api/dados/copia" download onClick={baixar}>
        <Icone nome="baixar" /><span>Baixar cópia de segurança</span>
      </a>
      {demo ? <p className="secao-texto">Restaurar uma cópia só existe nos dados reais.</p> : <Restaurar />}
    </section>
  );
}

function Restaurar() {
  const { avisar, recarregarEstado } = useApp();
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const escolher = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErro(null);
    setArquivo(e.target.files?.[0] ?? null);
    e.target.value = '';
  };

  const restaurar = async () => {
    if (!arquivo) return;
    if (!navigator.onLine) return avisar({ texto: 'Sem internet. Para restaurar, precisa de conexão.', erro: true });
    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch('/api/dados/restaurar', {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream' },
        body: arquivo,
        credentials: 'same-origin',
      });
      const dados = (await r.json().catch(() => null)) as { erro?: { mensagem?: string } } | null;
      if (!r.ok) throw new Error(dados?.erro?.mensagem ?? 'Não foi possível restaurar. Tente de novo.');
      setArquivo(null);
      limparCache();
      await recarregarEstado();
      avisar({ texto: 'Cópia restaurada. Os dados de antes ficaram guardados no servidor.' });
    } catch (e) {
      setErro(e instanceof TypeError ? 'Sem conexão com o servidor. Tente de novo.' : (e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="restaurar">
      <h3 className="secao-subtitulo">Restaurar uma cópia</h3>
      <p className="secao-texto">
        Troca todos os dados de agora pelos da cópia. O que foi marcado depois da cópia sai do app; no Google Agenda continua
        e aparece aqui como compromisso. Os dados de agora ficam guardados no servidor, por precaução.
      </p>
      <input ref={entrada} type="file" accept=".db,application/octet-stream" className="so-leitor" tabIndex={-1} aria-hidden="true" onChange={escolher} />
      {!arquivo ? (
        <button className="btn-secundario" onClick={() => entrada.current?.click()}>Escolher arquivo da cópia</button>
      ) : (
        <div className="restaurar-confirmar" role="group" aria-label="Confirmar restauração">
          <p>Restaurar <strong>{arquivo.name}</strong>? Todos os dados de agora serão trocados pelos da cópia.</p>
          <div className="linha-botoes">
            <button className="btn-secundario perigo" onClick={restaurar} disabled={enviando}>{enviando ? 'Restaurando…' : 'Restaurar e trocar os dados'}</button>
            <button className="btn-secundario" onClick={() => setArquivo(null)} disabled={enviando}>Cancelar</button>
          </div>
        </div>
      )}
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </div>
  );
}
