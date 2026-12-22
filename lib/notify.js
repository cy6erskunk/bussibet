// Notifications on this device: the service worker, the push subscription, and local notices.
import { api } from './client-api.js';

export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const worker = () => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready);
const bytes = key => Uint8Array.from(atob((key + '='.repeat(-key.length & 3)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// 'on' | 'off' | 'blocked' | 'unsupported'. `relink`: tell the server too, in case another player used this browser.
export async function pushState({ relink = false } = {}) {
  if (!canPush()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const sub = await (await worker()).pushManager.getSubscription();
  if (sub && relink) await api('/api/push', { method: 'POST', body: sub });
  return sub ? 'on' : 'off';
}
export async function enablePush() {
  if (!canPush()) throw new Error(isIos() && !isInstalled() ? 'Add BussiBet to your Home Screen first, then turn this on from there.' : 'This browser cannot show notifications.');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');
  const { key } = await api('/api/push'), reg = await worker();
  let sub;
  try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }); }
  catch {
    // Left over from an older key, or the browser's push service cannot be reached.
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }); }
    catch { throw new Error('This browser could not set up notifications. Try again later.'); }
  }
  await api('/api/push', { method: 'POST', body: sub });
}
export async function disablePush() {
  const sub = canPush() && await (await worker()).pushManager.getSubscription();
  if (!sub) return;
  await api('/api/push', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}
// A notice from the open app, only when it is in the background. Shares tags with pushes, so they do not pile up.
export async function notifyHidden(title, body, tag) {
  if (!document.hidden || !canPush() || Notification.permission !== 'granted') return;
  try { (await worker()).showNotification(title, { body, tag, icon: '/icon-192.png', badge: '/badge-96.png' }); } catch {}
}
