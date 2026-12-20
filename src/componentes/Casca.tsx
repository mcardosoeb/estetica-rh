'use client';
/** Moldura do app: topo com a logo, as três áreas (e Resultados no computador), o botão Marcar sempre à mão, folhas e avisos. */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useApp } from '@/cliente/app';
import { usePreferencia } from '@/cliente/preferencias';
import { rascunhoVazio } from '@/cliente/rascunho';
import { AvisoFlutuante } from './AvisoFlutuante';
import { Folhas } from './Folhas';
import { Icone } from './Icone';
import { Logo } from './Logo';
import { TelaEntrar } from '@/telas/Entrar';

function Aba({ href, rotulo, atual, classe = '' }: { href: string; rotulo: string; atual: boolean; classe?: string }) {
  return <Link href={href} className={`aba${atual ? ' atual' : ''}${classe ? ` ${classe}` : ''}`} aria-current={atual ? 'page' : undefined}>{rotulo}</Link>;
}

const MENU = ['aberto', 'fechado'] as const;

export function Casca({ children }: { children: React.ReactNode }) {
  const { estado, erroEstado, folha, abrir, rascunho, setRascunho, online } = useApp();
  const caminho = usePathname();
  // na tela larga, o menu do lado se esconde na seta e volta nos três pontinhos
  const [menu, trocarMenu] = usePreferencia('menu', 'aberto', MENU);

  if (erroEstado?.codigo === 'login' || caminho === '/entrar') return <TelaEntrar />;

  const area = caminho === '/' ? 'hoje' : caminho.split('/')[1];
  const marcar = () => {
    if (!rascunho) setRascunho(rascunhoVazio());
    abrir({ tipo: 'marcar' });
  };

  const textoMarcar = rascunho && folha?.tipo !== 'marcar' && rascunho.passo !== 'cliente' ? 'Continuar' : 'Marcar';

  return (
    <div className={`casca${menu === 'fechado' ? ' sem-menu' : ''}`}>
      <header className="topo">
        {menu === 'fechado' && (
          <button className="icon-btn so-largo mostrar-menu" onClick={() => trocarMenu('aberto')} aria-label="Mostrar o menu" title="Mostrar o menu">
            <Icone nome="pontos" />
          </button>
        )}
        <Link href="/" className="topo-logo" aria-label="Hoje"><Logo tipo="completa" /></Link>
        <div className="topo-dir">
          {menu === 'fechado' && <button className="marcar-topo so-largo" onClick={marcar}><Icone nome="mais" /><span>{textoMarcar}</span></button>}
          {estado?.mundo === 'demo' && (
            <Link href="/ajustes#demonstracao" className="selo-demo">
              <span>Dados fictícios</span>
              {estado.demoSimulada && <span>horário simulado</span>}
            </Link>
          )}
          {!online && <span className="selo-offline">Sem internet</span>}
          <Link href="/ajustes" className={`icon-btn${area === 'ajustes' ? ' atual' : ''}`} aria-label="Ajustes"><Icone nome="ajustes" /></Link>
        </div>
      </header>
      <main className="principal">{children}</main>
      <nav className="abas" aria-label="Áreas">
        <Aba href="/" rotulo="Hoje" atual={area === 'hoje'} />
        <Aba href="/agenda" rotulo="Agenda" atual={area === 'agenda'} />
        <Aba href="/clientes" rotulo="Clientes" atual={area === 'clientes'} />
        {/* Resultados é a área do computador: no celular e no tablet o link não aparece */}
        <Aba href="/resultados" rotulo="Resultados" atual={area === 'resultados'} classe="so-computador" />
        <button className="marcar" onClick={marcar}>
          <Icone nome="mais" /><span>{textoMarcar}</span>
        </button>
        <button className="esconder-menu so-largo" onClick={() => trocarMenu('fechado')} aria-label="Esconder o menu" title="Esconder o menu">
          <Icone nome="voltar" />
        </button>
      </nav>
      <AvisoFlutuante />
      {folha && <Folhas />}
    </div>
  );
}
