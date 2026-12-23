// GET: the player's crews, races and duels, and what crewmates have caught lately.
// POST { mode, name, metric, hours }: start one. Answers with its invite code.
import { asPlayer, body } from '../../../lib/api.js';
import { createCompetition, crewFeed, listCompetitions } from '../../../lib/competitions.js';

export const GET = req => asPlayer(req, async ({ db, user, now }) =>
  ({ competitions: await listCompetitions(db, user, now), feed: await crewFeed(db, user, now) }));
export const POST = req => asPlayer(req, async ({ db, user, now }) => createCompetition(db, user, await body(req), now));
