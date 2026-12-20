import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { APP } from '@/lib/config';
import { Aplicativo } from '@/cliente/app';
import { Casca } from '@/componentes/Casca';
import './globals.css';
import './app.css';

const inter = localFont({
  src: './fonts/Inter-variavel.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--fonte',
});

export const metadata: Metadata = {
  title: { default: APP.nome, template: `%s | ${APP.nome}` },
  description: `Agenda de trabalho de ${APP.marca}`,
  applicationName: APP.nome,
  appleWebApp: { capable: true, title: APP.nomeCurto, statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // Android: o teclado encolhe a tela em vez de cobrir (janelas e campos ficam à vista)
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body>
        <Aplicativo>
          <Casca>{children}</Casca>
        </Aplicativo>
      </body>
    </html>
  );
}
