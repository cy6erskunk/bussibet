// POST { lat, lon, accuracy }: check in at the stop for this bet.
import { asPlayer, betId, body } from '../../../../../lib/api.js';
import { checkIn } from '../../../../../lib/bets.js';
import * as feeds from '../../../../../lib/feeds.js';

export const POST = (req, { params }) => asPlayer(req, async ({ db, user, now, key }) => {
  const id = betId(await params);
  const { lat, lon, accuracy } = await body(req);
  return checkIn(db, feeds, user, id, { lat, lon, accuracy }, now, { key });
});
