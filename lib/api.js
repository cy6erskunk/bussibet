// Shared plumbing for the game's API routes: who is asking, the database, errors as JSON.
import { after } from 'next/server';
import { getAuth } from './auth/server.js';
import { getDb } from './db.js';
import * as feeds from './feeds.js';
import { GameError } from './bets.js';
import { send } from './push.js';
import { tick } from './reminders.js';

const { FeedError } = feeds;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

// Sends due reminders after answering, at most once a minute per server. With this, any player's
// open app keeps everyone's reminders moving, even where cron only runs once a day.
let ticked = 0;
function tickSoon(db) {
  if (Date.now() - ticked < 60e3) return;
  ticked = Date.now();
  after(() => tick(db, feeds, send, Math.floor(Date.now() / 1000)).catch(e => console.error('tick failed', e)));
}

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
    tickSoon(db);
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
  let b;
  try { b = await req.json(); } catch {}
  if (!b || typeof b !== 'object') throw new GameError('Bad request.');
  return b;
}

export function numericId(params, what = 'bet') {
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new GameError(`No such ${what}.`, 404);
  return id;
}
