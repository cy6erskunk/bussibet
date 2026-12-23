// POST { departureId, double?, walk? }: bet on a bus from the live feed. `walk`: seconds to the stop, for the reminder.
import { asPlayer, body } from '../../../lib/api.js';
import { placeBet, GameError } from '../../../lib/bets.js';
import * as feeds from '../../../lib/feeds.js';

export const POST = req => asPlayer(req, async ({ db, user, now, key }) => {
  const { departureId, double, walk } = await body(req);
  if (typeof departureId !== 'string' || departureId.length > 300) throw new GameError('Unknown bus.');
  return { bet: await placeBet(db, feeds, user, departureId, now, { key, double: double === true, walk }) };
});
