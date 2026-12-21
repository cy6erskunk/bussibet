// DELETE: take back a bet placed less than a minute ago.
import { asPlayer, betId } from '../../../../lib/api.js';
import { undoBet } from '../../../../lib/bets.js';

export const DELETE = (req, { params }) => asPlayer(req, async ({ db, user, now }) => {
  await undoBet(db, user, betId(await params), now);
  return { ok: true };
});
