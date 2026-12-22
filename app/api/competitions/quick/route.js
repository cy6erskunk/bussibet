// POST: a duel against whoever is waiting for one, or a place in the queue.
import { asPlayer } from '../../../../lib/api.js';
import { quickDuel } from '../../../../lib/competitions.js';
import { send } from '../../../../lib/push.js';

export const POST = req => asPlayer(req, async ({ db, user, now }) => {
  const { rival, ...r } = await quickDuel(db, user, now);
  if (rival) await send(db, rival, { title: 'Your duel is on!', body: 'A rival just took the challenge. You have 3 days.', tag: `race-${r.code}`, url: '/?tab=compete' });
  return r;
});
