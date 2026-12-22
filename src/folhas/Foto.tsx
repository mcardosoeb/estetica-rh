'use client';
/** Uma foto grande: data, área (dá para corrigir), comparar e apagar. */
import { useState } from 'react';
import { useDados } from '@/cliente/api';
import { useApp } from '@/cliente/app';
import { acaoEvolucao, urlFoto } from '@/cliente/evolucao';
import { AREAS, nomeArea } from '@/lib/evolucao';
import { dataCompleta } from '@/lib/tempo';
import { primeiroNome } from '@/lib/texto';
import type { EvolucaoDTO } from '@/lib/tipos';
import { Folha } from '@/componentes/Folha';
import { Carregando } from '@/componentes/Estados';

export function FolhaFoto({ clienteId, fotoId }: { clienteId: string; fotoId: string }) {
  const { fechar, abrir, mudar, avisar } = useApp();
  const { dados: evo } = useDados<EvolucaoDTO>(`/api/clientes/${clienteId}/evolucao`);
  const [trocando, setTrocando] = useState(false);
  const [apagar, setApagar] = useState(false);
  if (!evo) return <Folha titulo="Foto" onFechar={fechar}><Carregando texto="Abrindo…" /></Folha>;
  const f = evo.fotos.find(x => x.id === fotoId);
  if (!f) return <Folha titulo="Foto" onFechar={fechar}><p className="secao-vazia">Essa foto foi apagada.</p></Folha>;
  const mesmas = evo.fotos.filter(x => x.area === f.area).length;

  const mudarArea = async (area: string) => {
    if (await mudar(() => acaoEvolucao({ acao: 'area_foto', id: f.id, area }))) { setTrocando(false); avisar({ texto: `Agora em ${nomeArea(area).toLowerCase()}.` }); }
  };
  const confirmarApagar = async () => {
    if (await mudar(() => acaoEvolucao({ acao: 'apagar_foto', id: f.id }))) { fechar(); avisar({ texto: 'Foto apagada.' }); }
  };

  return (
    <Folha titulo={`${nomeArea(f.area)}: ${primeiroNome(evo.nome)}`} onFechar={fechar} classe="folha-foto">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="foto-grande" src={urlFoto(f.id)} alt={`${nomeArea(f.area)}, ${dataCompleta(f.data)}`} style={{ aspectRatio: `${f.largura} / ${f.altura}` }} />
      <p className="folha-lead">{dataCompleta(f.data)}</p>
      <div className="linha-botoes">
        {mesmas >= 2 && <button className="btn-secundario" onClick={() => abrir({ tipo: 'comparar', clienteId, area: f.area })}>Comparar</button>}
        <button className="btn-secundario" onClick={() => setTrocando(t => !t)} aria-expanded={trocando}>Mudar a área</button>
      </div>
      {trocando && (
        <div className="chips-linha">
          {AREAS.map(a => <button key={a.k} className={`chip pequeno${a.k === f.area ? ' ligado' : ''}`} onClick={() => void mudarArea(a.k)}>{a.nome}</button>)}
        </div>
      )}
      {apagar ? (
        <div className="bloco-secundario">
          <p className="folha-texto">Apagar esta foto para sempre?</p>
          <div className="linha-botoes">
            <button className="btn-secundario" onClick={() => setApagar(false)}>Voltar</button>
            <button className="btn-perigo" onClick={() => void confirmarApagar()}>Apagar foto</button>
          </div>
        </div>
      ) : <button className="link-btn" onClick={() => setApagar(true)}>Apagar foto</button>}
    </Folha>
  );
}
