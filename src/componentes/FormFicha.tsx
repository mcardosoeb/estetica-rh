'use client';
/**
 * Formulário da ficha de saúde (no app e na página que a cliente preenche sozinha).
 * Cada pergunta é Não/Sim; no Sim, algumas pedem um detalhe. Depois: fototipo, tipo de pele e pelo.
 */
import { CORES_PELO, ESPESSURAS_PELO, FOTOTIPOS, PERGUNTAS, TIPOS_PELE, type Ficha } from '@/lib/evolucao';

export const FICHA_VAZIA: Ficha = { respostas: {}, fototipo: null, tipoPele: null, peloCor: null, peloEspessura: null };

export function fichaCompleta(f: Ficha): boolean {
  return PERGUNTAS.every(p => typeof f.respostas[p.k]?.sim === 'boolean');
}

interface Props {
  ficha: Ficha;
  onMudar: (f: Ficha) => void;
  /** Na página da cliente, falamos com ela ("você"); no app, as perguntas são as mesmas. */
  paraCliente?: boolean;
  /** Mostra o aviso das perguntas sem resposta. */
  conferir?: boolean;
}

export function FormFicha({ ficha, onMudar, paraCliente = false, conferir = false }: Props) {
  const responder = (k: string, sim: boolean) => onMudar({ ...ficha, respostas: { ...ficha.respostas, [k]: { sim, detalhe: sim ? ficha.respostas[k]?.detalhe ?? null : null } } });
  const detalhar = (k: string, detalhe: string) => onMudar({ ...ficha, respostas: { ...ficha.respostas, [k]: { sim: true, detalhe } } });
  const faltam = PERGUNTAS.filter(p => typeof ficha.respostas[p.k]?.sim !== 'boolean').length;

  return (
    <div className="ficha-form">
      <fieldset className="ficha-grupo">
        <legend className="ficha-legenda">Saúde</legend>
        <p className="ficha-dica">{paraCliente ? 'Responda com calma. Essas respostas ajudam a escolher o tratamento certo para você.' : 'Toque em Não ou Sim em cada pergunta.'}</p>
        <ol className="ficha-perguntas">
          {PERGUNTAS.map(p => {
            const r = ficha.respostas[p.k];
            const sem = conferir && typeof r?.sim !== 'boolean';
            return (
              <li key={p.k} className={`ficha-pergunta${r?.sim ? ' sim' : ''}${sem ? ' sem-resposta' : ''}`}>
                <span className="ficha-texto" id={`p-${p.k}`}>{p.texto}</span>
                <div className="sim-nao" role="radiogroup" aria-labelledby={`p-${p.k}`}>
                  <button type="button" role="radio" aria-checked={r?.sim === false} className={r?.sim === false ? 'ligado' : ''} onClick={() => responder(p.k, false)}>Não</button>
                  <button type="button" role="radio" aria-checked={r?.sim === true} className={r?.sim === true ? 'ligado sim' : ''} onClick={() => responder(p.k, true)}>Sim</button>
                </div>
                {r?.sim && p.detalhe && (
                  <input className="ficha-detalhe" value={r.detalhe ?? ''} maxLength={200} placeholder={p.detalhe} aria-label={p.detalhe}
                    onChange={e => detalhar(p.k, e.target.value)} />
                )}
              </li>
            );
          })}
        </ol>
        {conferir && faltam > 0 && <p className="ficha-faltam" role="alert">Falta responder {faltam} {faltam === 1 ? 'pergunta' : 'perguntas'}.</p>}
      </fieldset>

      <fieldset className="ficha-grupo">
        <legend className="ficha-legenda">{paraCliente ? 'Sua pele' : 'Pele'}</legend>
        <p className="ficha-dica">{paraCliente ? 'Qual mais parece com a sua pele quando pega sol?' : 'Fototipo (Fitzpatrick)'}</p>
        <div className="fototipos" role="radiogroup" aria-label="Fototipo">
          {FOTOTIPOS.map(f => (
            <button key={f.n} type="button" role="radio" aria-checked={ficha.fototipo === f.n} className={`fototipo${ficha.fototipo === f.n ? ' ligado' : ''}`}
              onClick={() => onMudar({ ...ficha, fototipo: ficha.fototipo === f.n ? null : f.n })}>
              <span className="fototipo-cor" style={{ background: f.cor }} aria-hidden="true" />
              <span className="fototipo-nome">{f.nome}</span>
              <span className="fototipo-sub">{f.sub}</span>
            </button>
          ))}
        </div>
        <Escolha titulo="Tipo de pele" opcoes={TIPOS_PELE} valor={ficha.tipoPele} onMudar={v => onMudar({ ...ficha, tipoPele: v })} />
      </fieldset>

      <fieldset className="ficha-grupo">
        <legend className="ficha-legenda">Pelos</legend>
        <p className="ficha-dica">Importa para a epilação com luz.</p>
        <Escolha titulo="Cor" opcoes={CORES_PELO} valor={ficha.peloCor} onMudar={v => onMudar({ ...ficha, peloCor: v })} />
        <Escolha titulo="Espessura" opcoes={ESPESSURAS_PELO} valor={ficha.peloEspessura} onMudar={v => onMudar({ ...ficha, peloEspessura: v })} />
      </fieldset>
    </div>
  );
}

function Escolha({ titulo, opcoes, valor, onMudar }: { titulo: string; opcoes: readonly string[]; valor: string | null; onMudar: (v: string | null) => void }) {
  return (
    <div className="ficha-escolha">
      <span className="ficha-escolha-titulo" id={`e-${titulo}`}>{titulo}</span>
      <div className="chips-linha" role="radiogroup" aria-labelledby={`e-${titulo}`}>
        {opcoes.map(o => (
          <button key={o} type="button" role="radio" aria-checked={valor === o} className={`chip${valor === o ? ' ligado' : ''}`} onClick={() => onMudar(valor === o ? null : o)}>{o}</button>
        ))}
      </div>
    </div>
  );
}
