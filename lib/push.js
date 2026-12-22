// Web push. The app makes its own VAPID keys on first use and keeps them in the database,
// so there is nothing to set up. Failures never reach the player: a lost push is not an error.
import * as webpush from 'web-push';
import { GameError } from './bets.js';

// Only the browsers' own push services, so a made-up subscription cannot point the server elsewhere.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com|([\w-]+\.)*push\.apple\.com)$/;
const MAX_DEVICES = 10;

let vapid;
async function vapidKeys(db) {
  if (vapid) return vapid;
  await db.query("INSERT INTO app_config (key, value) VALUES ('vapid', $1) ON CONFLICT DO NOTHING", [JSON.stringify(webpush.generateVAPIDKeys())]);
  return vapid = (await db.query("SELECT value FROM app_config WHERE key = 'vapid'")).rows[0].value;
}
export const publicKey = async db => (await vapidKeys(db)).publicKey;

export async function subscribe(db, user, sub, now) {
  let url;
  try { url = new URL(sub.endpoint); } catch { throw new GameError('Bad subscription.'); }
  const { p256dh, auth } = sub.keys || {};
  if (url.protocol !== 'https:' || url.port || !PUSH_HOSTS.test(url.hostname) || sub.endpoint.length > 1000) throw new GameError('This browser\'s push service is not supported.');
  if (![p256dh, auth].every(k => typeof k === 'string' && /^[\w-]{10,200}=*$/.test(k))) throw new GameError('Bad subscription.');
  await db.query(
    `INSERT INTO push_subscriptions (endpoint, user_id, keys, created) VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, keys = EXCLUDED.keys`,
    [sub.endpoint, user.id, JSON.stringify({ p256dh, auth }), now]);
  await db.query(`DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint NOT IN
    (SELECT endpoint FROM push_subscriptions WHERE user_id = $1 ORDER BY created DESC LIMIT ${MAX_DEVICES})`, [user.id]);
}
export const unsubscribe = (db, user, endpoint) =>
  db.query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [user.id, String(endpoint)]);

// message: { title, body, tag, url, ttl }. A later message with the same tag replaces the earlier one.
export async function send(db, userId, { ttl = 3600, ...message }) {
  const subs = (await db.query('SELECT endpoint, keys FROM push_subscriptions WHERE user_id = $1', [userId])).rows;
  if (!subs.length) return 0;
  const { publicKey, privateKey } = await vapidKeys(db);
  const subject = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://bussibet.invalid';
  const sent = await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification(s, JSON.stringify(message), { vapidDetails: { subject, publicKey, privateKey }, TTL: ttl, urgency: 'high', timeout: 8000 });
      return 1;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [s.endpoint]);
      else console.error('push failed', e.statusCode || e.message);
      return 0;
    }
  }));
  return sent.reduce((a, b) => a + b, 0);
}
