const CACHE = 'bohmalhar-v6';
const SHELL = [
  './', './index.html', './model.js?v=6', './profiles.js?v=6', './app.js?v=6', './styles.css?v=4', './gym-hero.jpg',
  './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './type.css', './dm-sans.woff2', './manrope.woff2', './avatar-guilherme.png', './avatar-suelen.png',
  ...['bench-press', 'dumbbells', 'pec-deck', 'cable', 'pulldown', 'cable-row',
    'leg-press', 'leg-extension', 'leg-curl', 'barbell', 'incline-bench', 'hip-thrust',
    'calf-raise'].map(name => './gear-' + name + '.jpg')
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('bohmalhar-') && name !== CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin
      || !url.href.startsWith(self.registration.scope)) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).then(response => {
      if (!response.ok) throw new Error('Navigation unavailable');
      return response;
    }).catch(() => caches.match('./index.html')));
    return;
  }

  event.respondWith(caches.match(event.request).then(response => response || fetch(event.request)));
});

