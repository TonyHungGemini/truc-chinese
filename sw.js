const VERSION = 'truc-v1';
const TTS_CACHE = 'truc-tts-v1';
const PIPER_CACHE = 'truc-piper-v1';

const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './js/sentences.data.js',
  './js/passages.data.js',
  './js/content.js',
  './js/text.js',
  './js/store.js',
  './js/ai.js',
  './js/tts.js',
  './js/piper-voices.js',
  './js/piper.js',
  './js/piper.worker.js',
  './js/speech.js',
  './js/quiz.js',
  './js/icons.js',
  './tts/piper/ort.wasm.min.js',
  './tts/piper/ort-wasm-simd.wasm',
  './tts/piper/phonemize.js',
  './tts/piper/piper_phonemize.wasm',
  './tts/piper/piper_phonemize.data',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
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
            .filter((k) => k !== VERSION && k !== TTS_CACHE && k !== PIPER_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function networkFirst(req) {
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      const cache = await caches.open(VERSION);
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch {
    const cache = await caches.open(VERSION);
    return (
      (await cache.match(req, { ignoreSearch: true })) ||
      (await cache.match('./index.html')) ||
      (await cache.match('./')) ||
      Response.error()
    );
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) {
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') cache.put(req, res).catch(() => {});
      })
      .catch(() => {});
    return hit;
  }
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/__tts/')) return;
  if (url.pathname.includes('/__piper/')) return;
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req));
    return;
  }
  event.respondWith(cacheFirst(req));
});
