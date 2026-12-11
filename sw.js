const CACHE = 'bohmalhar-v10';
const SHELL = [
  './', './index.html', './model.js?v=10', './profiles.js?v=6', './routines.js?v=9', './app.js?v=10',
  './report.js?v=10', './styles.css?v=10', './gym-hero.jpg',
  './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './type.css', './dm-sans.woff2', './manrope.woff2', './avatar-guilherme.png', './avatar-suelen.png',
  ...['bench-press', 'dumbbells', 'pec-deck', 'cable', 'pulldown', 'cable-row',
    'leg-press', 'leg-extension', 'leg-curl', 'barbell', 'incline-bench', 'hip-thrust',
    'calf-raise'].map(name => './gear-' + name + '.jpg')
];

self.addEventListener('install', event => {
  const assets = SHELL.map(path => path === './' || path === './index.html'
    ? new Request(path, { cache: 'reload' }) : path);
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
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

