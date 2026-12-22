'use client';
/**
 * Termos: a cliente lê no aparelho e assina com o dedo. O texto fica guardado como foi assinado.
 * Também mostra um termo já assinado (com a assinatura) e permite registrar que a cliente cancelou.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, type Folha as TipoFolha } from '@/cliente/app';
import { useDados } from '@/cliente/api';
import { acaoEvolucao, assinaturaBase64 } from '@/cliente/evolucao';
import { APP } from '@/lib/config';
import { MODELOS_TERMO, textoTermo, type ModeloTermo } from '@/lib/evolucao';
import { dataCompleta, paraLocal, msDe, hh } from '@/lib/tempo';
import { primeiroNome } from '@/lib/texto';
import type { EvolucaoDTO, TermoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';

export function FolhaTermo({ clienteId, modelo: modeloInicial, voltar }: { clienteId: string; modelo?: ModeloTermo | null; voltar?: TipoFolha }) {
  const { fechar, abrir, mudar, avisar } = useApp();
  const { dados: evo } = useDados<EvolucaoDTO>(`/api/clientes/${clienteId}/evolucao`);
  const [modelo, setModelo] = useState<ModeloTermo | null>(modeloInicial ?? null);
  const [li, setLi] = useState(false);
  const [assinou, setAssinou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const guardarCanvas = useCallback((c: HTMLCanvasElement | null) => { canvas.current = c; }, []);
  const sair = voltar ? () => abrir(voltar) : fechar;

  if (!evo) return <Folha titulo="Termo" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;
  const nome = primeiroNome(evo.nome);

  if (!modelo) {
    const assinados = new Set(evo.termos.filter(t => !t.revogadoEm).map(t => t.modelo));
    return (
      <Folha titulo={`Termo para ${nome}`} onFechar={fechar} onVoltar={voltar ? sair : null}>
        <ul className="lista-escolha">
          {MODELOS_TERMO.map(m => (
            <li key={m.k}>
              <button className="escolha" onClick={() => setModelo(m.k)}>
                <span className="escolha-texto"><span className="escolha-titulo">{m.titulo}</span>
                  <span className="escolha-sub">{assinados.has(m.k) ? 'Já assinado. Pode assinar de novo.' : 'Ainda não assinado'}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </Folha>
    );
  }

  const m = MODELOS_TERMO.find(x => x.k === modelo)!;
  const texto = textoTermo(modelo, evo.nome, APP.marca);
  const assinar = async () => {
    if (!canvas.current || !assinou || !li || enviando) return;
    setEnviando(true);
    const r = await mudar(() => acaoEvolucao({ acao: 'termo', clienteId, modelo, assinatura: assinaturaBase64(canvas.current!) }));
    setEnviando(false);
    if (r) { sair(); avisar({ texto: `${m.titulo.replace(/:.*/, '')} assinado por ${nome}.` }); }
  };

  return (
    <Folha titulo={m.titulo} onFechar={fechar} onVoltar={modeloInicial ? (voltar ? sair : null) : () => setModelo(null)} classe="folha-termo"
      rodape={<button className="btn-primario largo" disabled={!assinou || !li || enviando} onClick={() => void assinar()}>{enviando ? 'Guardando…' : `Assinar como ${nome}`}</button>}>
      <p className="termo-para">Passe o aparelho para {nome} ler e assinar.</p>
      <div className="termo-texto" tabIndex={0} aria-label="Texto do termo">
        {texto.split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <label className="lembrar">
        <input type="checkbox" checked={li} onChange={e => setLi(e.target.checked)} />
        <span>Li e concordo</span>
      </label>
      <Assinatura onCanvas={guardarCanvas} onMudar={setAssinou} />
    </Folha>
  );
}

function Assinatura({ onCanvas, onMudar }: { onCanvas: (c: HTMLCanvasElement | null) => void; onMudar: (tem: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  const ultimo = useRef<[number, number] | null>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = c.getBoundingClientRect();
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#12343C';
    onCanvas(c);
    return () => onCanvas(null);
  }, [onCanvas]);
  const ponto = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const limpar = () => {
    const c = canvas.current;
    if (!c) return;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    onMudar(false);
  };
  return (
    <div className="assinatura">
      <div className="assinatura-cab">
        <span id="assinatura-rotulo">Assinatura</span>
        <button className="btn-texto" onClick={limpar}>Limpar</button>
      </div>
      <canvas ref={canvas} className="assinatura-area" role="img" aria-labelledby="assinatura-rotulo"
        onPointerDown={e => { desenhando.current = true; ultimo.current = ponto(e); (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!desenhando.current || !ultimo.current) return;
          const ctx = canvas.current!.getContext('2d')!;
          const p = ponto(e);
          ctx.beginPath();
          ctx.moveTo(...ultimo.current);
          ctx.lineTo(...p);
          ctx.stroke();
          ultimo.current = p;
          onMudar(true);
        }}
        onPointerUp={() => { desenhando.current = false; ultimo.current = null; }}
        onPointerCancel={() => { desenhando.current = false; ultimo.current = null; }} />
      <span className="assinatura-linha" aria-hidden="true">Assine com o dedo dentro do quadro</span>
    </div>
  );
}

/** Um termo já assinado. */
export function FolhaVerTermo({ id }: { id: string }) {
  const { fechar, mudar, avisar } = useApp();
  const { dados: t } = useDados<TermoDTO & { texto: string; cliente: string }>(`/api/termos/${id}`);
  const [revogar, setRevogar] = useState(false);
  if (!t) return <Folha titulo="Termo" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;
  const quando = (iso: string) => { const l = paraLocal(msDe(iso)); return `${dataCompleta(l.data)}, às ${hh(l.min)}`; };
  return (
    <Folha titulo={t.titulo} onFechar={fechar} classe="folha-termo">
      <p className="termo-para">{t.revogadoEm ? `Cancelado em ${quando(t.revogadoEm).toLowerCase()}.` : `Assinado por ${t.cliente}.`}</p>
      <div className="termo-texto" tabIndex={0} aria-label="Texto do termo">
        {t.texto.split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="termo-assinatura" src={`/api/termos/${t.id}/assinatura`} alt={`Assinatura de ${t.cliente}`} />
      <p className="termo-data">{quando(t.assinadoEm)}</p>
      <div className="linha-botoes termo-acoes">
        <button className="btn-secundario" onClick={() => window.print()}>Imprimir ou salvar PDF</button>
      </div>
      {!t.revogadoEm && (revogar ? (
        <div className="bloco-secundario">
          <p className="folha-texto">Registrar que {primeiroNome(t.cliente)} cancelou este termo? Ele continua guardado, marcado como cancelado.</p>
          <div className="linha-botoes">
            <button className="btn-secundario" onClick={() => setRevogar(false)}>Voltar</button>
            <button className="btn-perigo" onClick={async () => { if (await mudar(() => acaoEvolucao({ acao: 'revogar_termo', id: t.id }))) { fechar(); avisar({ texto: 'Termo marcado como cancelado.' }); } }}>Marcar como cancelado</button>
          </div>
        </div>
      ) : <button className="link-btn" onClick={() => setRevogar(true)}>A cliente cancelou</button>)}
    </Folha>
  );
}
