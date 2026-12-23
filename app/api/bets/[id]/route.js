// DELETE: take back a bet placed less than a minute ago.
import { asPlayer, numericId } from '../../../../lib/api.js';
import { undoBet } from '../../../../lib/bets.js';

export const DELETE = (req, { params }) => asPlayer(req, async ({ db, user, now }) => {
  await undoBet(db, user, numericId(await params), now);
  return { ok: true };
});
