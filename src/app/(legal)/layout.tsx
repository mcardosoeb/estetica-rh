import Link from 'next/link';
import './legal.css';

export default function LayoutLegal({ children }: { children: React.ReactNode }) {
  return (
    <main className="legal">
      <Link href="/" aria-label="Rafaela Holsbach Estética, abrir o app"><span className="legal-logo" /></Link>
      {children}
      <nav className="legal-rodape" aria-label="Páginas">
        <Link href="/privacidade">Privacidade</Link>
        <Link href="/termos">Termos de uso</Link>
        <Link href="/agendar">Agendar horário</Link>
      </nav>
    </main>
  );
}
