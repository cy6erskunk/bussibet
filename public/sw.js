// Shows pushes and opens the game when one is tapped. No caching: bus times must be live.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let m = {};
  try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || 'BussiBet', {
    body: m.body, tag: m.tag, renotify: !!m.tag, icon: '/icon-192.png', badge: '/badge-96.png', data: { url: m.url || '/' }, vibrate: [60, 60, 60],
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => new URL(c.url).origin === self.location.origin);
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    open.postMessage({ open: url });
  })());
});
