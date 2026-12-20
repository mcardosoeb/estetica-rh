import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { APP } from '@/lib/config';
import { Aplicativo } from '@/cliente/app';
import { Casca } from '@/componentes/Casca';
import './globals.css';
import './app.css';

const archivo = localFont({
  src: './fonts/Archivo-variavel.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--fonte',
  declarations: [{ prop: 'font-stretch', value: '62% 125%' }],
});

export const metadata: Metadata = {
  title: { default: APP.nome, template: `%s | ${APP.nome}` },
  description: `Agenda de trabalho de ${APP.marca}`,
  applicationName: APP.nome,
  appleWebApp: { capable: true, title: APP.nomeCurto, statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0A2C35',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={archivo.variable}>
      <body>
        <Aplicativo>
          <Casca>{children}</Casca>
        </Aplicativo>
      </body>
    </html>
  );
}
