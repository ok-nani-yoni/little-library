/* 아일라와 스텔라의 작은 서재 — 서비스워커
   책·표지·그림·배경음악을 미리 받아 두어 인터넷이 없어도 책이 열리게 합니다.
   VERSION은 index.html의 BUILD와 같은 값으로 맞춥니다(새로 올릴 때 둘 다 바꿉니다). */
const VERSION = '20261218103600';
const CACHE = 'little-library-' + VERSION;

/* 앱 셸: 첫 화면, 매니페스트, 아이콘, 표지, 책 본문 모두 */
const CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'bgm.mp3',
  './bgm2.mp3',
  './bgm3.mp3',
  'icon.png',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-512-maskable.png',
  'covers/byeori.png',
  'covers/nalssi.png',
  'covers/upa1.png',
  'books/byeori.html',
  'books/nalssi.html',
  'books/upa1.html'
];

/* ?v=BUILD 같은 꼬리표를 떼고 경로로만 보관합니다. */
const keyOf = (url) => url.origin + url.pathname;

const putCopy = async (cache, req, res) => {
  try {
    if (!res) return;
    if (res.ok || res.type === 'opaque') await cache.put(keyOf(new URL(req.url)), res.clone());
  } catch (e) { /* 저장이 안 되어도 화면은 그대로 보여 줍니다 */ }
};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map((u) =>
      cache.add(new Request(u, { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* 화면·책 본문은 새 파일을 먼저 확인하고, 인터넷이 없으면 받아 둔 것을 씁니다. */
const networkFirst = async (req) => {
  const cache = await caches.open(CACHE);
  try {
    /* 같은 주소라도 서버에 새 파일이 있는지 확인하고 받습니다(HTTP 캐시에 묻힌 옛 책을 피함). */
    const res = await fetch(req, { cache: 'no-cache' });
    if (res && res.ok) await putCopy(cache, req, res);
    return res;
  } catch (e) {
    const hit = await cache.match(keyOf(new URL(req.url)), { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const home = await cache.match(new URL('index.html', self.registration.scope).href);
      if (home) return home;
    }
    return new Response('인터넷이 없고 이 파일은 아직 받아 두지 못했어요.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
};

/* 그림·표지·음악·글꼴은 받아 둔 것을 먼저 씁니다. */
const cacheFirst = async (req) => {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(keyOf(new URL(req.url)), { ignoreSearch: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    await putCopy(cache, req, res);
    return res;
  } catch (e) {
    return new Response('', { status: 504, statusText: 'offline' });
  }
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const same = url.origin === self.location.origin;
  /* index.html이 새 버전을 찾을 때 붙이는 ?t= 요청은 반드시 네트워크로 */
  if (url.searchParams.has('t')) { event.respondWith(networkFirst(req)); return; }

  if (!same) {
    if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) event.respondWith(cacheFirst(req));
    return;
  }

  const isHTML = req.mode === 'navigate' || /\.html$/i.test(url.pathname) || url.pathname.endsWith('/');
  event.respondWith(isHTML ? networkFirst(req) : cacheFirst(req));
});
