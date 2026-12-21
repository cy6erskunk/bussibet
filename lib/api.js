// Shared plumbing for the game's API routes: who is asking, the database, errors as JSON.
import { getAuth } from './auth/server.js';
import { getDb } from './db.js';
import { FeedError } from './feeds.js';
import { GameError } from './bets.js';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

// Runs fn({ user, db, now, key }) for a signed-in player and turns errors into JSON responses.
export async function asPlayer(req, fn) {
  let user;
  try {
    user = (await getAuth().getSession()).data?.user;
  } catch (e) {
    return json({ error: e.message }, 503);
  }
  if (!user) return json({ error: 'Sign in to bet on real buses.' }, 401);
  try {
    const db = getDb();
    const key = req.headers.get('x-digitransit-key') || undefined;
    return json(await fn({ user, db, now: Math.floor(Date.now() / 1000), key }));
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.message }, e.status);
    if (e instanceof FeedError) return json({ error: e.message }, 502);
    if (/is not set up/.test(e.message)) return json({ error: e.message }, 503);
    console.error(e);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
}

export async function body(req) {
  try { return await req.json(); } catch { throw new GameError('Bad request.'); }
}

export function betId(params) {
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new GameError('No such bet.', 404);
  return id;
}
