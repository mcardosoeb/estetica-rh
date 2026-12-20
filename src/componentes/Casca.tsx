'use client';
/** Moldura do app: topo com a logo, as quatro áreas, o botão Marcar sempre à mão, folhas e avisos. */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useApp } from '@/cliente/app';
import { usePreferencia } from '@/cliente/preferencias';
import { rascunhoVazio } from '@/cliente/rascunho';
import { AvisoFlutuante } from './AvisoFlutuante';
import { Folhas } from './Folhas';
import { Icone, type NomeIcone } from './Icone';
import { Logo } from './Logo';
import { Notificacoes } from './Notificacoes';
import { TelaEntrar } from '@/telas/Entrar';

function Aba({ href, rotulo, icone, atual, classe = '' }: { href: string; rotulo: string; icone: NomeIcone; atual: boolean; classe?: string }) {
  return (
    <Link href={href} className={`aba${atual ? ' atual' : ''}${classe ? ` ${classe}` : ''}`} aria-current={atual ? 'page' : undefined}>
      <Icone nome={icone} /><span>{rotulo}</span>
    </Link>
  );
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
          {estado && <Notificacoes />}
          <Link href="/ajustes" className={`icon-btn${area === 'ajustes' ? ' atual' : ''}`} aria-label="Ajustes"><Icone nome="ajustes" /></Link>
        </div>
      </header>
      <main className="principal">{children}</main>
      <nav className="abas" aria-label="Áreas" data-fechado={menu === 'fechado' ? '' : undefined}>
        <Aba href="/" rotulo="Hoje" icone="casa" atual={area === 'hoje'} />
        <Aba href="/agenda" rotulo="Agenda" icone="calendario" atual={area === 'agenda'} />
        <Aba href="/clientes" rotulo="Clientes" icone="pessoas" atual={area === 'clientes'} />
        <Aba href="/resultados" rotulo="Resultados" icone="grafico" atual={area === 'resultados'} />
        {/* tela larga: atalhos do menu do lado (no celular ficam em Ajustes, na engrenagem) */}
        <p className="abas-secao" aria-hidden="true">Cadastros</p>
        <Aba href="/ajustes/procedimentos" rotulo="Procedimentos" icone="lista" atual={caminho.startsWith('/ajustes/procedimentos')} classe="aba-extra" />
        <p className="abas-secao" aria-hidden="true">Ajustes</p>
        <Aba href="/ajustes/link" rotulo="Link de agendamento" icone="link" atual={caminho === '/ajustes/link'} classe="aba-extra" />
        <Aba href="/ajustes/google" rotulo="Google Agenda" icone="nuvem" atual={caminho === '/ajustes/google'} classe="aba-extra" />
        <Aba href="/ajustes/dados" rotulo="Planilhas e cópia" icone="baixar" atual={caminho === '/ajustes/dados'} classe="aba-extra" />
        <Aba href="/ajustes" rotulo="Todos os ajustes" icone="ajustes" atual={caminho === '/ajustes'} classe="aba-extra" />
        <button className="marcar" onClick={marcar}>
          <Icone nome="mais" /><span>{textoMarcar}{textoMarcar === 'Marcar' && <span className="marcar-mais"> horário</span>}</span>
        </button>
      </nav>
      {/* seta flutuante na borda do menu: esconde e mostra a coluna (gira para o lado em que a coluna vai) */}
      <button className="alternar-coluna alternar-menu so-largo" onClick={() => trocarMenu(menu === 'aberto' ? 'fechado' : 'aberto')}
        aria-label={menu === 'aberto' ? 'Esconder o menu' : 'Mostrar o menu'} aria-expanded={menu === 'aberto'} title={menu === 'aberto' ? 'Esconder o menu' : 'Mostrar o menu'}>
        <Icone nome="voltar-duplo" />
      </button>
      <AvisoFlutuante />
      {folha && <Folhas />}
    </div>
  );
}
