const CACHE_VERSION = 'turtle-soup-v2';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const STATIC_CACHE = `${CACHE_VERSION}-static`;

const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

const OFFLINE_HTML = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#2B2118" />
  <title>오프라인 - 사건 수첩과 사라진 진상</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: #2B2118;
      color: #F4ECD8;
      font-family: system-ui, -apple-system, sans-serif;
      text-align: center;
    }
    .card {
      max-width: 360px;
      padding: 28px 24px;
      border-radius: 10px;
      background: #F4ECD8;
      color: #2C221E;
      border: 2px solid #C59B27;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    h1 { font-size: 1.25rem; margin: 0 0 10px; }
    p { font-size: 0.92rem; line-height: 1.55; margin: 0 0 20px; opacity: 0.85; word-break: keep-all; }
    button {
      padding: 10px 22px;
      border-radius: 6px;
      border: none;
      background: #7A1F2B;
      color: #F4ECD8;
      font-size: 0.95rem;
      font-weight: 700;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>사무소와 연결할 수 없습니다</h1>
    <p>실시간 멀티플레이 추리 게임은 인터넷 연결이 필요합니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.</p>
    <button onclick="location.reload()">다시 시도</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept realtime socket traffic or API endpoints
  if (url.pathname.startsWith('/socket.io') || url.pathname.startsWith('/api/')) {
    return;
  }

  // Network-first for HTML navigations so users always get the latest deployment
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(APP_SHELL_CACHE).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/');
          return (
            cached ||
            new Response(OFFLINE_HTML, {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // Cache-first for immutable Vite hashed assets and app icons
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/favicon.svg' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});
