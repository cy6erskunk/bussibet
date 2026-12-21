// GET: the player's totals, open bets and recent history (settling any missed buses first).
// POST { departureId }: bet on a bus from the live feed.
import { asPlayer, body } from '../../../lib/api.js';
import { listBets, placeBet, GameError } from '../../../lib/bets.js';
import * as feeds from '../../../lib/feeds.js';

export const GET = req => asPlayer(req, ({ db, user, now, key }) => listBets(db, feeds, user, now, { key }));

export const POST = req => asPlayer(req, async ({ db, user, now, key }) => {
  const { departureId } = await body(req);
  if (typeof departureId !== 'string' || departureId.length > 300) throw new GameError('Unknown bus.');
  return { bet: await placeBet(db, feeds, user, departureId, now, { key }) };
});
