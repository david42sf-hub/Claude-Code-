// Guarda la página para abrirla sin conexión. Con red usa siempre la versión más reciente.
const CACHE = 'planificador-2027', PAGE = new URL('./', self.location).href;
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.add(new Request(PAGE, { cache: 'reload' }))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  const net = fetch(e.request).then(async r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    await (await caches.open(CACHE)).put(PAGE, r.clone());
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  const saved = async () => (await caches.match(PAGE)) || net;
  const slow = new Promise(ok => setTimeout(ok, 3000)).then(saved);
  e.respondWith(Promise.race([net.catch(saved), slow]));
});
