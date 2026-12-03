// Lightweight network-first service worker for BandPilot PWA installability
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Never intercept Supabase API or OAuth requests
  if (url.hostname.includes('supabase.co') || url.pathname.includes('/auth/')) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
