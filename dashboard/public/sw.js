/* Frant ERP PWA Service Worker (v2 - App Shell + Offline POS Ready)
 * - Nunca intercepta /api/, /uploads/, /media/, .exe, .apk ni origenes externos críticos.
 * - Las navegaciones HTML consultan red con cache: 'no-store' para reflejar despliegues al instante,
 *   guardan copia actualizada de respaldo del shell y abren el ERP offline si se cae la señal.
 * - Cachea assets inmutables de Vite (/assets/), íconos (/brand/) y fuentes para operar offline.
 */

const CACHE_NAME = 'frant-erp-shell-v4';
const OFFLINE_SHELL_KEY = '/_frant_offline_shell.html';
const STATIC_ASSETS = [
  '/login',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/brand/pwa-icon-192.png',
  '/brand/pwa-icon-512.png',
  '/brand/apple-touch-icon.png',
];

const FALLBACK_OFFLINE_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="theme-color" content="#121417" />
  <title>Frant ERP — Sin conexión</title>
  <style>
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; background:#121417; color:#F8F6F0; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:24px; text-align:center; }
    .card { max-width:360px; width:100%; background:#1A1D23; border:1px solid rgba(255,255,255,0.12); border-radius:20px; padding:28px 22px; }
    .badge { display:inline-block; font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:#FF6B52; font-weight:700; margin-bottom:10px; }
    h1 { font-size:20px; margin:0 0 8px; }
    p { font-size:13px; color:rgba(248,246,240,.72); line-height:1.5; margin:0 0 20px; }
    button { width:100%; background:#D9381E; color:#fff; border:0; border-radius:12px; padding:13px 16px; font-weight:700; font-size:14px; cursor:pointer; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">FRANT ERP · MODO OFFLINE</div>
    <h1>Sin conexión para primera carga</h1>
    <p>Abre Frant ERP con internet al menos una vez después de actualizar para cachear la interfaz en este dispositivo.</p>
    <button onclick="window.location.reload()">Reintentar</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Nunca interferir con APIs en vivo, media, uploads ni instaladores nativos
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/uploads/') ||
    url.pathname.startsWith('/media/') ||
    url.pathname === '/sw.js' ||
    url.pathname.endsWith('.exe') ||
    url.pathname.endsWith('.apk')
  ) {
    return;
  }

  // Navegación SPA: red primero (sin caché obsoleta), guarda copia fresca de app shell y responde offline si no hay internet
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request.url, { cache: 'no-store', credentials: 'same-origin' }))
        .then((response) => {
          if (response && response.ok && (response.headers.get('content-type') || '').includes('text/html')) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(OFFLINE_SHELL_KEY, clone)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cachedShell = (await cache.match(OFFLINE_SHELL_KEY)) || (await cache.match('/'));
          return (
            cachedShell ||
            new Response(FALLBACK_OFFLINE_HTML, {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // Assets compilados de Vite con hash (/assets/), marca (/brand/) y manifiesto: cache-first + revalidación silenciosa
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/brand/') ||
    url.pathname.startsWith('/proposals/assets/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/favicon.svg'
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((netRes) => {
            if (netRes && netRes.ok) {
              cache.put(request, netRes.clone()).catch(() => undefined);
            }
            return netRes;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
