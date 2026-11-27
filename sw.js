/* Marinette website orders — "ready for pickup" notifications (Web Push).
   The push carries no data: on each push this worker reads the order's status
   (with the private token saved on this device when the customer asked to be
   notified) and shows ONE notification per order (tag = order id). Nothing is
   shown for an order that is no longer ready (collected or cancelled). */
function idbGet() {
  return new Promise((ok) => {
    const r = indexedDB.open('marinette-web-orders', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => ok(null);
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', 'readonly');
      const g = tx.objectStore('kv').get('active');
      g.onsuccess = () => ok(g.result || null);
      g.onerror = () => ok(null);
    };
  });
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const a = await idbGet();
    if (!a) return;
    let order = null;
    try {
      const headers = { 'Content-Type': 'application/json', apikey: a.key };
      if (/^eyJ/.test(a.key)) headers.Authorization = 'Bearer ' + a.key;
      const res = await fetch(a.url + '/rest/v1/rpc/web_order_status', {
        method: 'POST', headers, body: JSON.stringify({ p_order_id: a.id, p_token: a.token }),
      });
      order = await res.json();
    } catch (e) { /* offline: fall back to the saved number below */ }
    if (order && order.ok && order.status !== 'ready') return; // stale: collected / cancelled
    const label = (order && order.pickup_label) || a.label || '';
    const existing = await self.registration.getNotifications({ tag: 'ready-' + a.id });
    if (existing.length) return; // already shown for this order
    await self.registration.showNotification(`Your order ${label} is ready for pickup at Marinette kiosk.`, {
      body: `طلبك ${label} جاهز للاستلام من كشك مارينيت`,
      tag: 'ready-' + a.id,
      renotify: false,
      requireInteraction: true,
      icon: 'images/brand/logo-mark.webp',
      data: { url: self.registration.scope },
    });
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
