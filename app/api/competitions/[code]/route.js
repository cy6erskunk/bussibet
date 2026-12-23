// GET: what an invite is for. POST: join it. DELETE: leave (a duel under way is forfeited).
import { asPlayer } from '../../../../lib/api.js';
import { joinCompetition, leaveCompetition, peek } from '../../../../lib/competitions.js';

export const GET = (req, { params }) => asPlayer(req, async ({ db, user, now }) => peek(db, user, (await params).code, now));
export const POST = (req, { params }) => asPlayer(req, async ({ db, user, now }) => joinCompetition(db, user, (await params).code, now));
export const DELETE = (req, { params }) => asPlayer(req, async ({ db, user, now }) => {
  await leaveCompetition(db, user, (await params).code, now);
  return { ok: true };
});
