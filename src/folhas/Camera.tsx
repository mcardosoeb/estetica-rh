'use client';
/**
 * Câmera da evolução: a última foto da mesma área aparece transparente por cima da imagem ao vivo,
 * para repetir o ângulo e a distância. Grade de apoio, troca de câmera e, sem câmera, escolher arquivo.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDados } from '@/cliente/api';
import { useApp, type Folha as TipoFolha } from '@/cliente/app';
import { enviarFoto, prepararArquivo, prepararFoto, urlFoto } from '@/cliente/evolucao';
import { AREAS, nomeArea } from '@/lib/evolucao';
import { dataCurta } from '@/lib/tempo';
import { primeiroNome } from '@/lib/texto';
import type { EvolucaoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';

type Pronta = Awaited<ReturnType<typeof prepararFoto>> & { previa: string };

export function FolhaCamera({ clienteId, atendimentoId, area: areaInicial, voltar }: { clienteId: string; atendimentoId?: string | null; area?: string | null; voltar?: TipoFolha }) {
  const { fechar, abrir, avisar } = useApp();
  const { dados: evo, recarregar } = useDados<EvolucaoDTO>(`/api/clientes/${clienteId}/evolucao`);
  const [area, setArea] = useState<string | null>(areaInicial ?? null);
  const [frente, setFrente] = useState(false);
  const [grade, setGrade] = useState(true);
  const [guia, setGuia] = useState(35);
  const [semCamera, setSemCamera] = useState(false);
  const [pronta, setPronta] = useState<Pronta | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [tiradas, setTiradas] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const sair = voltar ? () => abrir(voltar) : fechar;
  const semApi = typeof navigator !== 'undefined' && !navigator.mediaDevices?.getUserMedia;

  // liga a câmera (e desliga ao sair ou trocar)
  useEffect(() => {
    if (!area || pronta) return;
    if (!navigator.mediaDevices?.getUserMedia) return;
    let fluxo: MediaStream | null = null;
    let cancelado = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: frente ? 'user' : { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then(s => {
        if (cancelado) { s.getTracks().forEach(t => t.stop()); return; }
        fluxo = s;
        if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => undefined); }
      })
      .catch(() => { if (!cancelado) setSemCamera(true); });
    return () => { cancelado = true; fluxo?.getTracks().forEach(t => t.stop()); };
  }, [area, frente, pronta]);

  const capturar = useCallback(async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const f = await prepararFoto(v, v.videoWidth, v.videoHeight);
    setPronta({ ...f, previa: URL.createObjectURL(f.imagem) });
  }, []);

  const doArquivo = async (file: File | undefined) => {
    if (!file) return;
    try {
      const f = await prepararArquivo(file);
      setPronta({ ...f, previa: URL.createObjectURL(f.imagem) });
    } catch {
      avisar({ texto: 'Não deu para abrir essa imagem. Escolha uma foto JPG ou PNG.', erro: true });
    }
  };

  const usar = async () => {
    if (!pronta || !area || enviando) return;
    setEnviando(true);
    try {
      await enviarFoto(pronta, { clienteId, atendimentoId, area });
      URL.revokeObjectURL(pronta.previa);
      setPronta(null);
      setTiradas(n => n + 1);
      void recarregar();
      avisar({ texto: `Foto de ${nomeArea(area).toLowerCase()} guardada.` });
    } catch (e) {
      avisar({ texto: (e as Error).message, erro: true });
    } finally {
      setEnviando(false);
    }
  };

  const semCam = semCamera || semApi;
  if (!evo) return <Folha titulo="Foto" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;
  const nome = primeiroNome(evo.nome);
  const anterior = area ? evo.fotos.find(f => f.area === area) ?? null : null;

  if (!area) {
    const usadas = [...new Set(evo.fotos.map(f => f.area))];
    return (
      <Folha titulo={`Foto de ${nome}`} onFechar={fechar} onVoltar={voltar ? sair : null} classe="folha-form">
        <p className="pergunta">De qual área?</p>
        {usadas.length > 0 && (
          <div className="chips-linha">
            {usadas.map(k => <button key={k} className="chip" onClick={() => setArea(k)}>{nomeArea(k)}</button>)}
          </div>
        )}
        <p className="campo-dica">{usadas.length ? 'Outras áreas' : 'Escolha a área'}</p>
        <div className="chips-linha">
          {AREAS.filter(a => !usadas.includes(a.k)).map(a => <button key={a.k} className="chip pequeno" onClick={() => setArea(a.k)}>{a.nome}</button>)}
        </div>
      </Folha>
    );
  }

  return (
    <Folha titulo={`${nomeArea(area)}: ${nome}`} onFechar={fechar} onVoltar={voltar ? sair : () => setArea(null)} classe="folha-camera"
      rodape={pronta ? (
        <div className="linha-botoes">
          <button className="btn-secundario" disabled={enviando} onClick={() => { URL.revokeObjectURL(pronta.previa); setPronta(null); }}>Tirar de novo</button>
          <button className="btn-primario" disabled={enviando} onClick={() => void usar()}>{enviando ? 'Guardando…' : 'Guardar foto'}</button>
        </div>
      ) : tiradas > 0 ? (
        <button className="btn-secundario largo" onClick={sair}>{voltar ? 'Voltar para a sessão' : 'Pronto'}</button>
      ) : null}>
      <div className={`camera-quadro${frente ? ' espelho' : ''}`}>
        {pronta ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="camera-previa" src={pronta.previa} alt="Foto tirada" />
        ) : semCam ? (
          <div className="camera-sem">
            <p>Não deu para abrir a câmera aqui. Tire a foto com a câmera do celular ou escolha da galeria.</p>
          </div>
        ) : (
          <>
            <video ref={video} className="camera-video" playsInline muted autoPlay aria-label="Imagem da câmera" />
            {anterior && guia > 0 && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="camera-guia" src={urlFoto(anterior.id)} alt="" style={{ opacity: guia / 100 }} />
            )}
            {grade && <div className="camera-grade" aria-hidden="true" />}
          </>
        )}
      </div>

      {!pronta && (
        <>
          {!semCam && (
            <div className="camera-acoes">
              <button className="btn-texto" onClick={() => setFrente(f => !f)}>Trocar câmera</button>
              <button className="camera-disparo" onClick={() => void capturar()} aria-label="Tirar foto"><span /></button>
              <button className="btn-texto" aria-pressed={grade} onClick={() => setGrade(g => !g)}>{grade ? 'Sem grade' : 'Grade'}</button>
            </div>
          )}
          {anterior && !semCam && (
            <label className="camera-guia-ctrl">
              <span>Foto de {dataCurta(anterior.data)} por cima</span>
              <input type="range" min={0} max={70} step={5} value={guia} onChange={e => setGuia(Number(e.target.value))} aria-valuetext={`${guia}%`} />
            </label>
          )}
          {!anterior && <p className="campo-dica">Primeira foto de {nomeArea(area).toLowerCase()}. Nas próximas, ela aparece transparente por cima para repetir o ângulo.</p>}
          <input ref={arquivo} type="file" accept="image/*" capture={semCam ? 'environment' : undefined} hidden onChange={e => { void doArquivo(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="link-btn" onClick={() => arquivo.current?.click()}>{semCam ? 'Abrir a câmera do celular' : 'Escolher da galeria'}</button>
        </>
      )}
    </Folha>
  );
}
