// GET ?city=&stop=: how many other players have called each bus at a stop. Numbers only.
import { asPlayer } from '../../../lib/api.js';
import { crowd } from '../../../lib/bets.js';

export const GET = req => asPlayer(req, async ({ db, user, now }) => {
  const q = new URL(req.url).searchParams;
  return { crowd: await crowd(db, user, q.get('city') || '', q.get('stop') || '', now) };
});
