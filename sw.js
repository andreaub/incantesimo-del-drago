// Conserva il gioco sul dispositivo, così funziona anche senza internet.
// Se cambia un file in media/, aumentare il numero di VERSIONE.
const VERSIONE = 'drago-1';
const PAGINA = ['./', 'style.css', 'game.js', 'manifest.webmanifest'];
const MEDIA = [
  'apertura.mp4',
  'bacio.mp4',
  'cinzel-decorative-latin-900-normal.woff2',
  'cinzel-latin-900-normal.woff2',
  'icona-180.png',
  'icona-192.png',
  'icona-512.png',
  'incantesimo.mp4',
  'menu.jpg',
  'menu.mp4',
  'musica-1-torneo.mp3',
  'musica-2-cripta.mp3',
  'musica-3-giostra.mp3',
  'prigioniera.jpg',
  'prigioniera.mp4',
  'sconfitta.mp4',
  'suoni.mp3',
  'vittoria.mp4',
].map(f => 'media/' + f);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIONE).then(c => c.addAll([...PAGINA, ...MEDIA])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(n => n.startsWith('drago-') && n !== VERSIONE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const saved = () => caches.open(VERSIONE).then(c => c.match(e.request, { ignoreSearch: true }));
  if (url.pathname.includes('/media/')) {
    // Filmati, musica e immagini: prima la copia salvata.
    e.respondWith(saved().then(r => r || fetch(e.request)));
  } else {
    // Pagina e codice: prima la rete, per ricevere gli aggiornamenti.
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(VERSIONE).then(c => c.put(e.request, copy))); }
      return r;
    }).catch(() => saved().then(r => r || Response.error())));
  }
});
