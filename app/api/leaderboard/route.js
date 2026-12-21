// GET: top players by points, and the signed-in player's rank.
import { asPlayer } from '../../../lib/api.js';
import { leaderboard } from '../../../lib/bets.js';

export const GET = req => asPlayer(req, ({ db, user }) => leaderboard(db, user));
