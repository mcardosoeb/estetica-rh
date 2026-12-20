import type { MetadataRoute } from 'next';
import { APP } from '@/lib/config';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP.nome,
    short_name: APP.nomeCurto,
    description: `Agenda de trabalho de ${APP.marca}`,
    lang: 'pt-BR',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#F4F6F8',
    theme_color: '#FFFFFF',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
