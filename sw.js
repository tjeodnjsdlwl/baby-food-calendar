// 인터넷이 끊겨도 앱이 열리게 한다. 기록은 여기서 다루지 않는다 (Firestore 가 따로 저장)
const CACHE = 'baby-food-calendar-6';
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const SHELL = ['./', 'css/app.css', 'icon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest',
  ...['alerts', 'app', 'ask', 'chat', 'cook', 'demo', 'firebase-config', 'foods', 'icons', 'logic', 'planner', 'push', 'shop', 'store', 'watch'].map((n) => `js/${n}.js`), 'js/holidays.json',
  `${SDK}/firebase-app.js`, `${SDK}/firebase-firestore.js`];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE)
  .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('baby-food-calendar') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* 글이 없어도 알림은 보여야 한다 */ }
  e.waitUntil(self.registration.showNotification(m.title ?? '이유식 달력', { body: m.body ?? '앱을 열어 확인해 주세요.', icon: 'icon-192.png', badge: 'icon-192.png', tag: 'stock', renotify: true }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('./'))));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) { // 새 판이 바로 보이게 인터넷 먼저, 안 되면 저장해 둔 것
    e.respondWith(fetch(e.request.mode === 'navigate' ? new Request(e.request.url, { cache: 'no-cache' }) : new Request(e.request, { cache: 'no-cache' })).then((res) => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
      return res;
    }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === 'navigate' ? caches.match('./') : undefined) ?? Response.error()));
  } else if (['www.gstatic.com', 'cdn.jsdelivr.net'].includes(url.hostname)) { // 판 번호가 박힌 주소라 내용이 안 바뀐다
    e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
      return res;
    })));
  }
});
