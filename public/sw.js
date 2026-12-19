/*
 * Encaixe: service worker simples.
 * Guarda só a "casca" do app (páginas, scripts, ícones e logo) para abrir sem internet.
 * Os dados da agenda nunca passam por aqui: o próprio app guarda a última agenda no aparelho
 * e avisa que está sem internet. Pedidos para /api seguem sempre direto para o servidor.
 */
const VERSAO = 'encaixe-v1';
const CASCA = ['/', '/agenda', '/clientes', '/ajustes'];
const ESTATICOS = ['/icons/', '/marca/', '/manifest.webmanifest', '/icon.png', '/apple-icon.png', '/favicon.ico'];

self.addEventListener('install', evento => {
  evento.waitUntil(
    caches
      .open(VERSAO)
      .then(cache => cache.addAll(CASCA))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches
      .keys()
      .then(chaves => Promise.all(chaves.filter(c => c !== VERSAO).map(c => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

function guardar(pedido, resposta) {
  if (resposta && resposta.ok && resposta.type === 'basic') {
    const copia = resposta.clone();
    caches.open(VERSAO).then(cache => cache.put(pedido, copia));
  }
  return resposta;
}

self.addEventListener('fetch', evento => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  // navegação interna do Next (RSC): sempre pela rede; sem internet, o Next recarrega a página e cai abaixo
  if (pedido.headers.get('RSC') || url.searchParams.has('_rsc')) return;

  if (pedido.mode === 'navigate') {
    evento.respondWith(
      fetch(pedido)
        .then(r => guardar(pedido, r))
        .catch(async () => (await caches.match(pedido, { ignoreSearch: true })) || (await caches.match('/')) || Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith('/_next/static/')) {
    // arquivos com nome único por versão: o guardado vale para sempre
    evento.respondWith(caches.match(pedido).then(c => c || fetch(pedido).then(r => guardar(pedido, r))));
    return;
  }

  if (ESTATICOS.some(p => url.pathname.startsWith(p))) {
    evento.respondWith(
      caches.match(pedido).then(c => {
        const rede = fetch(pedido)
          .then(r => guardar(pedido, r))
          .catch(() => c);
        return c || rede;
      }),
    );
  }
});
