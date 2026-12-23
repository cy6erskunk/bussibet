// GET: the key a browser needs to subscribe. POST: a PushSubscription. DELETE { endpoint }: stop pushing to that browser.
import { asPlayer, body } from '../../../lib/api.js';
import { lockPlayer } from '../../../lib/bets.js';
import { publicKey, subscribe, unsubscribe } from '../../../lib/push.js';

export const GET = req => asPlayer(req, async ({ db }) => ({ key: await publicKey(db) }));
export const POST = req => asPlayer(req, async ({ db, user, now }) => {
  const sub = await body(req);
  await db.tx(t => lockPlayer(t, user));
  await subscribe(db, user, sub, now);
  return { ok: true };
});
export const DELETE = req => asPlayer(req, async ({ db, user }) => {
  await unsubscribe(db, user, (await body(req)).endpoint);
  return { ok: true };
});
