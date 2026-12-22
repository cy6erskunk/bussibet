// GET ?scope=week|city|all&city=: top players, the signed-in player's rank, and last week's podium.
import { asPlayer } from '../../../lib/api.js';
import { leaderboard } from '../../../lib/bets.js';

export const GET = req => asPlayer(req, ({ db, user, now }) => {
  const q = new URL(req.url).searchParams;
  return leaderboard(db, user, { scope: q.get('scope') || 'all', city: q.get('city'), now });
});
