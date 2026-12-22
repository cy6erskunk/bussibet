// Reminders players set, and the few nudges they did not. `tick` sends whatever is due; it claims
// each item before sending, so it can run as often as you like, from several places at once.
import * as Core from './core.js';
import { GameError, lockPlayer } from './bets.js';
import { addDays, local } from './calendar.js';
import { finishDue, resultsToAnnounce } from './competitions.js';

const MAX_REMINDERS = 10, MAX_FAVORITES = 12;
const LATE = 20;                       // minutes: a reminder older than this is no longer any use
const QUIET = { from: 21 * 60, to: 8 * 60 }; // no unprompted nudges at night
const clock = t => { const { minute } = local(t); return `${Math.floor(minute / 60)}.${String(minute % 60).padStart(2, '0')}`; };

// Stops saved here are for showing to the player who saved them; bets always look stops up in the feed.
export function cleanStop(city, s) {
  const text = (v, max) => typeof v === 'string' && v.length <= max;
  if (!['foli', 'hsl'].includes(city) || !s || !text(s.id, 60) || !s.id || s.id.includes('|') || !text(s.name, 120) || !text(s.code ?? '', 20)
    || !(Math.abs(s.lat) <= 90) || !(Math.abs(s.lon) <= 180)) throw new GameError('Unknown stop.');
  return { id: s.id, name: s.name, code: s.code ?? '', lat: Number(s.lat), lon: Number(s.lon) };
}

export async function addFavorite(db, user, city, stop, now) {
  const s = cleanStop(city, stop);
  await db.tx(async t => {
    await lockPlayer(t, user);
    const { n } = (await t.query('SELECT COUNT(*) AS n FROM favorites WHERE user_id = $1 AND NOT (city = $2 AND stop_id = $3)', [user.id, city, s.id])).rows[0];
    if (Number(n) >= MAX_FAVORITES) throw new GameError(`You can star up to ${MAX_FAVORITES} stops.`, 409);
    await t.query(`INSERT INTO favorites (user_id, city, stop_id, stop, added) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (user_id, city, stop_id) DO UPDATE SET stop = EXCLUDED.stop`, [user.id, city, s.id, JSON.stringify(s), now]);
  });
}
export const removeFavorite = (db, user, city, stopId) =>
  db.query('DELETE FROM favorites WHERE user_id = $1 AND city = $2 AND stop_id = $3', [user.id, String(city), String(stopId)]);
export const listFavorites = async (db, user) =>
  (await db.query('SELECT city, stop FROM favorites WHERE user_id = $1 ORDER BY added', [user.id])).rows;

const toReminder = r => ({ id: Number(r.id), city: r.city, stop: r.stop, line: r.line, days: r.days, minute: r.minute, enabled: r.enabled });
export async function addReminder(db, user, { city, stop, line, days, minute }) {
  const s = cleanStop(city, stop);
  if (!Number.isInteger(days) || days < 1 || days > 127) throw new GameError('Pick at least one day.');
  if (!Number.isInteger(minute) || minute < 0 || minute > 1439) throw new GameError('Pick a time.');
  if (line != null && !(typeof line === 'string' && line.length <= 12)) throw new GameError('Unknown line.');
  return db.tx(async t => {
    await lockPlayer(t, user);
    const { n } = (await t.query('SELECT COUNT(*) AS n FROM reminders WHERE user_id = $1', [user.id])).rows[0];
    if (Number(n) >= MAX_REMINDERS) throw new GameError(`You can have up to ${MAX_REMINDERS} reminders.`, 409);
    return toReminder((await t.query('INSERT INTO reminders (user_id, city, stop, line, days, minute) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [user.id, city, JSON.stringify(s), line || null, days, minute])).rows[0]);
  });
}
export const listReminders = async (db, user) =>
  (await db.query('SELECT * FROM reminders WHERE user_id = $1 ORDER BY minute, id', [user.id])).rows.map(toReminder);
export async function setReminder(db, user, id, enabled) {
  const r = await db.query('UPDATE reminders SET enabled = $3 WHERE id = $1 AND user_id = $2 RETURNING id', [id, user.id, !!enabled]);
  if (!r.rowCount) throw new GameError('No such reminder.', 404);
}
export async function removeReminder(db, user, id) {
  const r = await db.query('DELETE FROM reminders WHERE id = $1 AND user_id = $2 RETURNING id', [id, user.id]);
  if (!r.rowCount) throw new GameError('No such reminder.', 404);
}

export const stopUrl = (city, stop) => `/?city=${city}&stop=${encodeURIComponent(stop.id)}`;

// Sends everything due. `send(db, userId, message)` is lib/push.js's, injectable for tests.
export async function tick(db, feeds, send, now) {
  const { day, minute, weekday } = local(now), count = { rides: 0, reminders: 0, nudges: 0, races: 0 };

  // Rides about to need leaving for. Whoever flips `reminded` sends it.
  const rides = (await db.query(
    `UPDATE bets b SET reminded = true FROM players p
     WHERE p.user_id = b.user_id AND b.status = 'open' AND NOT b.reminded AND b.remind_at <= $1 RETURNING b.*, p.prefs`, [now])).rows;
  await Promise.all(rides.filter(b => b.prefs?.rides !== false && Number(b.expected) > now).map(async b => {
    let expected = Number(b.expected);
    try {
      const d = (await feeds.departures(b.city, b.stop.id, { from: Number(b.scheduled) - 1800 })).departures.find(x => x.id === b.departure_id);
      if (d?.cancelled) return;
      if (d) expected = d.expected;
    } catch {}
    const mins = Math.max(1, Math.round((expected - now) / 60));
    count.rides += await send(db, b.user_id, { title: `Time to set off for line ${b.line}`,
      body: `It reaches ${b.stop.name} in ${mins} min, at ${clock(expected)}. ${b.points} points are waiting.`, tag: `ride-${b.id}`, url: '/?tab=rides', ttl: mins * 60 });
  }));

  // Reminders the player set, on their days, once a day.
  const reminders = (await db.query(
    `UPDATE reminders r SET last_day = $1 WHERE enabled AND minute <= $2 AND minute > $2::int - ${LATE}
       AND (days >> $3::int) & 1 = 1 AND last_day IS DISTINCT FROM $1 RETURNING *`, [day, minute, weekday])).rows;
  await Promise.all(reminders.map(async r => {
    let body = 'Call your bus before someone else beats you to it.';
    try {
      const { departures } = await feeds.departures(r.city, r.stop.id, { from: now });
      const next = departures.filter(d => !d.cancelled && d.scheduled - now >= Core.MIN_LEAD && (!r.line || d.line === r.line)).sort((a, b) => a.scheduled - b.scheduled).slice(0, 2);
      if (next.length) body = `${next.map(d => `Line ${d.line} at ${clock(d.scheduled)}`).join(', ')}. Call it now for up to ${Core.basePoints(next.at(-1).scheduled - now)} points.`;
    } catch {}
    count.reminders += await send(db, r.user_id, { title: r.line ? `Your line ${r.line} from ${r.stop.name}` : `Buses from ${r.stop.name}`,
      body, tag: `reminder-${r.id}`, url: stopUrl(r.city, r.stop), ttl: LATE * 60 });
  }));

  // Results of races and duels that just ended.
  await finishDue(db, now);
  await announce(db, send, await resultsToAnnounce(db, now), count);

  if (minute < QUIET.to || minute >= QUIET.from) return count;

  // Unprompted nudges: one a day at most, only to players who have a device registered and have not opted out.
  const nudge = async (kind, sql, params, message) => {
    const rows = (await db.query(
      `INSERT INTO nudges (user_id, day, kind)
       SELECT p.user_id, $1, $2 FROM players p WHERE (p.prefs->>'nudges') IS DISTINCT FROM 'false'
         AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = p.user_id)
         AND NOT EXISTS (SELECT 1 FROM nudges n WHERE n.user_id = p.user_id AND n.day = $1)
         AND NOT EXISTS (SELECT 1 FROM bets b WHERE b.user_id = p.user_id AND b.status = 'open') AND ${sql}
       LIMIT 200 ON CONFLICT DO NOTHING RETURNING user_id`, [day, kind, ...params])).rows;
    const players = rows.length ? (await db.query('SELECT * FROM players WHERE user_id = ANY($1::text[])', [rows.map(r => r.user_id)])).rows : [];
    await Promise.all(players.map(async p => { count.nudges += await send(db, p.user_id, message(p)); }));
  };
  if (minute >= 17 * 60) await nudge('streak', 'p.day_streak >= 2 AND p.last_day = $3', [addDays(day, -1)], p => ({
    title: `Your ${p.day_streak}-day streak ends at midnight`,
    body: p.shields ? `Catch one bus tonight, or let a shield cover it (${p.shields} left).` : 'Catch one bus tonight to keep it alive.', tag: 'nudge', url: '/' }));
  // One hello after five quiet days, then silence.
  if (minute >= 16 * 60) await nudge('comeback', 'p.last_day = $3', [addDays(day, -5)], () => ({
    title: 'Your bus misses you', body: 'Three fresh quests are up today, and the first catch comes with a mystery ticket.', tag: 'nudge', url: '/' }));

  // Races in their last three hours, once each.
  const closing = (await db.query(
    `UPDATE competitions SET warned = true WHERE NOT finished AND NOT warned AND ends > $1 AND ends < $2 RETURNING id, name, code`, [now, now + 3 * 3600])).rows;
  for (const c of closing) {
    const members = (await db.query(`SELECT p.user_id, p.prefs FROM competition_members m JOIN players p USING (user_id) WHERE m.competition_id = $1`, [c.id])).rows;
    await Promise.all(members.filter(m => m.prefs?.rivals !== false).map(async m => {
      count.races += await send(db, m.user_id, { title: `${c.name} ends soon`, body: 'Under three hours left. One more bus could settle it.', tag: `race-${c.code}`, url: '/?tab=compete' });
    }));
  }
  await db.query('DELETE FROM nudges WHERE day < $1', [addDays(day, -14)]);
  return count;
}

async function announce(db, send, results, count) {
  await Promise.all(results.filter(r => r.of > 1 && r.prefs?.rivals !== false).map(async r => {
    count.races += await send(db, r.user, { title: r.won ? `You won ${r.name}! 🏆` : `${r.name} is over`,
      body: r.won ? 'The trophy is yours. Rematch?' : `You finished ${r.rank} of ${r.of}. Ready for a rematch?`, tag: `race-${r.code}`, url: '/?tab=compete' });
  }));
}
