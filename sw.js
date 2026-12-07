// 改動任何檔案後，把版本號加一
const V = 'coffeelog-v46';
const FONTS = 'coffeelog-fonts';
const FILES = ['./', 'index.html', 'style.css', 'skin.css', 'shell.css', 'y2k.css', 'themes.css', 'theme.js', 'i18n.js', 'lang-en.js', 'lang-ja.js', 'lang-hi.js', 'app.js', 'cupping.js', 'sync.js', 'config.js', 'cloud.js', 'social.js', 'place.js', 'where.js', 'club.js', 'set.js', 'club.png', 'desk.js', 'easy.js', 'sub.js', 'fun.js', 'scan.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('coffeelog-') && k !== V && k !== FONTS).map(k => caches.delete(k)))
    .then(() => self.clients.claim()).then(() => ks.some(k => /^coffeelog-v(\d|1\d|20)$/.test(k)) ? self.clients.matchAll({ type: 'window' }) : []).then(l => { l.forEach(c => c.navigate(c.url).catch(() => { })); }))));
self.addEventListener('fetch', e => {
  if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(e.request.url)) // 字體：先用快取，離線也能顯示
    return e.respondWith(caches.open(FONTS).then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }));
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
