/* Marinette website orders — "ready for pickup" notifications (Web Push).
   The push carries no data. This device keeps one entry per order it asked to
   be notified about (a shared phone may hold two customers' orders); on each
   push the worker reads each order's status (with its private token) and shows
   ONE notification per order that is ready (tag = order id, remembered even
   after it is dismissed). Ended orders (collected / cancelled) are forgotten. */
function idb(mode, work) {
  return new Promise((ok) => {
    const r = indexedDB.open('marinette-web-orders', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => ok(null);
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', mode);
      const out = work(tx.objectStore('kv'));
      tx.oncomplete = () => ok(out && 'result' in out ? out.result : null);
      tx.onerror = () => ok(null);
    };
  });
}
async function savedOrders() {
  const keys = (await idb('readonly', (kv) => kv.getAllKeys())) || [];
  const values = (await idb('readonly', (kv) => kv.getAll())) || [];
  // 'active': the single entry kept by the first version of the page.
  // (Not `key`: each entry has its own `key`, the site's API key.)
  return keys.map((k, i) => ({ entry: k, order: values[i] }))
    .filter((s) => s.order && s.order.id && (String(s.entry).startsWith('order:') || s.entry === 'active'))
    .filter((s, i, all) => all.findIndex((o) => o.order.id === s.order.id) === i); // one entry per order
}
const put = (key, value) => idb('readwrite', (kv) => kv.put(value, key));
const forget = (key) => idb('readwrite', (kv) => kv.delete(key));

async function readStatus(a) {
  try {
    const headers = { 'Content-Type': 'application/json', apikey: a.key };
    if (/^eyJ/.test(a.key)) headers.Authorization = 'Bearer ' + a.key;
    const res = await fetch(a.url + '/rest/v1/rpc/web_order_status', {
      method: 'POST', headers, body: JSON.stringify({ p_order_id: a.id, p_token: a.token }),
    });
    return await res.json();
  } catch (e) {
    return null; // offline
  }
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  // Old image caches (a new IMG_CACHE name drops every stored photo at once).
  for (const k of await caches.keys()) if (k.startsWith('marinette-img-') && k !== IMG_CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

/* Menu photos for repeat visits. GitHub Pages lets the browser keep files 10 minutes only, so a
   returning customer downloaded every photo again. Same-origin images only (never the order
   server, never the page itself): served from this cache, refreshed in the background at most
   once a day, so a replaced photo shows from the next visit. */
const IMG_CACHE = 'marinette-img-v1';
const IMG_REFRESH_MS = 24 * 60 * 60 * 1000;
const IMG_PATH = /\/images\/.+\.(webp|png|jpe?g|avif|svg)$/i;
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !IMG_PATH.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(IMG_CACHE);
    const hit = await cache.match(req, { ignoreSearch: false });
    const refresh = () => fetch(req).then(async (res) => {
      if (res.ok && res.type === 'basic') {
        const headers = new Headers(res.headers);
        headers.set('x-mstore-cached-at', String(Date.now()));
        await cache.put(req, new Response(await res.clone().blob(), { status: res.status, statusText: res.statusText, headers }));
      }
      return res;
    });
    if (hit) {
      const at = Number(hit.headers.get('x-mstore-cached-at') || 0);
      if (Date.now() - at > IMG_REFRESH_MS) event.waitUntil(refresh().catch(() => {}));
      return hit;
    }
    try { return await refresh(); } catch (e) { return Response.error(); }
  })());
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const saved = await savedOrders();
    const states = await Promise.all(saved.map((s) => readStatus(s.order)));
    const shown = [];
    for (let i = 0; i < saved.length; i++) {
      const { entry, order: a } = saved[i];
      const status = states[i];
      if (status && status.ok && ['collected', 'rejected', 'expired'].includes(status.status)) { await forget(entry); continue; }
      if (a.notified) continue; // one notification per order, even after it was dismissed
      if (!status || !status.ok || status.status !== 'ready') continue;
      const label = status.pickup_label || a.label || '';
      await self.registration.showNotification(`Your order ${label} is ready for pickup at Marinette kiosk.`, {
        body: `طلبك ${label} جاهز للاستلام من كشك مارينيت`,
        tag: 'ready-' + a.id,
        renotify: false,
        requireInteraction: true,
        icon: 'images/brand/logo-mark.webp',
        data: { url: self.registration.scope },
      });
      await put(entry, { ...a, notified: true });
      shown.push(label);
    }
    // Offline and nothing could be checked: the saved number, once (the push says an order is ready).
    if (!shown.length && saved.length === 1 && !states[0] && !saved[0].order.notified) {
      const { entry, order: a } = saved[0];
      await self.registration.showNotification(`Your order ${a.label || ''} is ready for pickup at Marinette kiosk.`, {
        body: `طلبك ${a.label || ''} جاهز للاستلام من كشك مارينيت`,
        tag: 'ready-' + a.id, renotify: false, requireInteraction: true,
        icon: 'images/brand/logo-mark.webp', data: { url: self.registration.scope },
      });
      await put(entry, { ...a, notified: true });
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow(event.notification.data && event.notification.data.url || './');
  })());
});
