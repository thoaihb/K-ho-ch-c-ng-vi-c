const CACHE_NAME = 'auto1-pwa-shell-v1';
const STATIC_SHELL_URLS = [
  '/',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

const BYPASS_HOST_PATTERNS = [
  /\.supabase\.co$/i,
  /\.supabase\.in$/i,
  /script\.google\.com$/i,
  /script\.googleusercontent\.com$/i,
  /googleapis\.com$/i,
  /drive\.google\.com$/i,
  /lh3\.googleusercontent\.com$/i,
  /firebaseapp\.com$/i,
  /firebaseio\.com$/i,
];

function shouldBypassRequest(request) {
  if (!request || request.method !== 'GET') return true;
  let parsed;
  try {
    parsed = new URL(request.url);
  } catch {
    return true;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return true;
  }

  // Strictly never cache Supabase, Google Drive Webhook, Google APIs, or any cross-origin requests
  if (parsed.origin !== self.location.origin) {
    return true;
  }

  for (const pattern of BYPASS_HOST_PATTERNS) {
    if (pattern.test(parsed.hostname)) {
      return true;
    }
  }

  if (
    parsed.pathname.startsWith('/api/') ||
    parsed.pathname.startsWith('/rest/v1/') ||
    parsed.pathname.startsWith('/realtime/v1/') ||
    parsed.pathname.startsWith('/auth/v1/')
  ) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          STATIC_SHELL_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' }))
          )
        )
      )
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
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (shouldBypassRequest(request)) {
    return;
  }

  // Network-first for same-origin app shell & static assets so updates arrive immediately
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const fallback = await caches.match('/');
          if (fallback) return fallback;
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      })
  );
});
