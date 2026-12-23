// The game on the server: bets are placed, checked in and settled here, with the same
// rules (lib/core.js) the browser uses. Times come from the server clock and the feeds.
// `feeds` is lib/feeds.js, injectable for tests.
import * as Core from './core.js';
import { AVATARS } from './avatars.js';
import { parseDepartureId } from './departures.js';
import { rewardCatch } from './rewards.js';
import { weekOf } from './calendar.js';

export class GameError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const UNDO_WINDOW = 60;
const HISTORY = 30;

// Row <-> the bet shape lib/core.js works on. Core matches bets by `id` = departure id.
const toBet = r => ({
  key: Number(r.id), id: r.departure_id, city: r.city, stop: r.stop, line: r.line, headsign: r.headsign,
  scheduled: Number(r.scheduled), expected: Number(r.expected), expectedDep: r.expected_dep == null ? null : Number(r.expected_dep),
  lead: r.lead, points: r.points, placed: Number(r.placed), status: r.status,
  settled: r.settled == null ? null : Number(r.settled), won: r.won, sprint: r.sprint, double: r.double,
});
export const toPlayer = r => ({
  points: r.points, streak: r.streak, best: r.best, wins: r.wins, losses: r.losses,
  dayStreak: r.day_streak, bestDays: r.best_days, lastDay: r.last_day, shields: r.shields,
});
// The name others see: the player's nickname, else their first name. Never a full name or an email.
export const displayName = r => r.nick || (r.name && !r.name.includes('@') && r.name.trim().split(/\s+/)[0]) || 'Player';
export const avatarOf = r => r.avatar || AVATARS[[...r.user_id].reduce((n, c) => n + c.charCodeAt(0), 0) % 4];
// What the browser gets: `id` is the bet's own id; `departureId` matches the departure list.
export const publicBet = b => ({ ...b, id: b.key, departureId: b.id, key: undefined });

export async function lockPlayer(t, user) {
  await t.query(
    `INSERT INTO players (user_id, name) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET name = COALESCE(EXCLUDED.name, players.name)`,
    [user.id, user.name || null]);
  return toPlayer((await t.query('SELECT * FROM players WHERE user_id = $1 FOR UPDATE', [user.id])).rows[0]);
}

const savePlayer = (t, user, p) => t.query(
  `UPDATE players SET points=$2, streak=$3, best=$4, wins=$5, losses=$6, day_streak=$7, best_days=$8, last_day=$9, shields=$10
   WHERE user_id=$1`,
  [user.id, p.points, p.streak, p.best, p.wins, p.losses, p.dayStreak, p.bestDays, p.lastDay, p.shields]);

async function save(t, user, player, bet) {
  await savePlayer(t, user, player);
  await t.query('UPDATE bets SET status=$2, settled=$3, won=$4, sprint=$5, expected=$6, expected_dep=$7 WHERE id=$1',
    [bet.key, bet.status, bet.settled, bet.won ?? null, bet.sprint ?? null, bet.expected, bet.expectedDep]);
}

// What the rewards depend on: every caught bet, what was already given, and rivalry counts.
export async function rewardContext(t, user) {
  const q = (text) => t.query(text, [user.id]).then(r => r.rows);
  const caught = (await q("SELECT * FROM bets WHERE user_id = $1 AND status = 'won' ORDER BY settled")).map(toBet);
  const have = new Set((await q('SELECT key FROM rewards WHERE user_id = $1')).map(r => r.key));
  const earned = (await q('SELECT badge FROM badges WHERE user_id = $1 ORDER BY at')).map(r => r.badge);
  const favorites = new Set((await q('SELECT stop_id FROM favorites WHERE user_id = $1')).map(r => r.stop_id));
  const [n] = await q(`SELECT race_wins, (SELECT COUNT(*) FROM competition_members m JOIN competitions c ON c.id = m.competition_id
    WHERE m.user_id = $1 AND c.mode = 'crew') AS crews FROM players WHERE user_id = $1`);
  const questDays = [...have].filter(k => k.startsWith('quests:')).length;
  return { caught, have, earned, favorites, extra: { questDays, raceWins: n?.race_wins || 0, crews: Number(n?.crews || 0) } };
}
export async function saveBadges(t, user, badges, now) {
  for (const b of badges)
    await t.query('INSERT INTO badges (user_id, badge, at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [user.id, b, now]);
}

// Latest prediction for an open bet, or null if the feed can't say (keep the old one then).
async function latest(feeds, bet, key) {
  try {
    const { departures } = await feeds.departures(bet.city, bet.stop.id, { from: bet.scheduled - 1800, key });
    return departures.find(d => d.id === bet.id) || null;
  } catch {
    return null;
  }
}
const applyLatest = (bet, d) => { if (d) Object.assign(bet, { expected: d.expected, expectedDep: d.expectedDep }); };

// Settles open bets whose check-in window has closed (after a last look at the feed),
// then returns the player and their open and recent bets.
export async function listBets(db, feeds, user, now, { key } = {}) {
  const due = (await db.query("SELECT * FROM bets WHERE user_id = $1 AND status = 'open'", [user.id])).rows.map(toBet)
    .filter(b => now > Core.windowOf(b).closes);
  const fresh = new Map();
  for (const b of due) fresh.set(b.key, await latest(feeds, b, key));
  const notices = [];
  await db.tx(async t => {
    const player = await lockPlayer(t, user);
    for (const b0 of due) {
      const row = (await t.query("SELECT * FROM bets WHERE id = $1 AND status = 'open'", [b0.key])).rows[0];
      if (!row) continue;
      const bet = toBet(row), d = fresh.get(b0.key);
      if (d?.cancelled) { Core.settle(player, bet, 'void', now); notices.push({ bet: bet.key, outcome: 'void' }); }
      else {
        applyLatest(bet, d);
        if (now <= Core.windowOf(bet).closes) { await save(t, user, player, bet); continue; }
        Core.settle(player, bet, 'lost', now); notices.push({ bet: bet.key, outcome: 'lost' });
      }
      await save(t, user, player, bet);
    }
  });
  const player = toPlayer((await db.query('SELECT * FROM players WHERE user_id = $1', [user.id])).rows[0]);
  const open = (await db.query("SELECT * FROM bets WHERE user_id = $1 AND status = 'open' ORDER BY scheduled", [user.id])).rows;
  const done = (await db.query("SELECT * FROM bets WHERE user_id = $1 AND status <> 'open' ORDER BY settled DESC NULLS LAST LIMIT $2",
    [user.id, HISTORY])).rows;
  return { player, bets: [...open, ...done].map(r => publicBet(toBet(r))), notices };
}

// Places a bet on a departure, looked up in the live feed by its id.
export async function placeBet(db, feeds, user, departureId, now, { key, double = false, walk } = {}) {
  const ref = parseDepartureId(departureId);
  if (!ref) throw new GameError('Unknown bus.');
  const { stop, departures } = await feeds.departures(ref.city, ref.stopId, { from: ref.scheduled - 60, key });
  const dep = departures.find(d => d.id === departureId);
  if (!dep) throw new GameError('That bus is no longer listed. Refresh the stop and try again.', 409);
  if (dep.cancelled) throw new GameError('That bus is cancelled.', 409);
  return db.tx(async t => {
    await lockPlayer(t, user);
    const mine = (await t.query("SELECT * FROM bets WHERE user_id = $1 AND (status = 'open' OR departure_id = $2 OR (double AND placed > $3))",
      [user.id, departureId, now - 2 * 86400])).rows.map(toBet);
    const err = Core.validateBet(mine, dep, now);
    if (err) throw new GameError(err, 409);
    if (double && Core.doubleUsed(mine, now)) throw new GameError('You have already used today\'s daily double.', 409);
    const lead = dep.scheduled - now;
    // The walk to the stop is worked out on the phone, so the player's position never leaves it here.
    const remindAt = Core.leaveAt(dep.expected, Number.isFinite(walk) ? Math.min(Math.max(walk, 0), 5400) : 0);
    const row = (await t.query(
      `INSERT INTO bets (user_id, departure_id, city, stop, line, headsign, scheduled, expected, expected_dep, lead, points, placed, double, remind_at, reminded)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [user.id, dep.id, ref.city, JSON.stringify(stop), dep.line, dep.headsign, dep.scheduled, dep.expected,
        dep.expectedDep ?? null, lead, Core.basePoints(lead), now, !!double, remindAt, remindAt <= now + 60])).rows[0];
    return publicBet(toBet(row));
  });
}

// Takes back a bet within a minute of placing it.
export async function undoBet(db, user, betId, now) {
  const r = await db.query("DELETE FROM bets WHERE id = $1 AND user_id = $2 AND status = 'open' AND placed >= $3 RETURNING id",
    [betId, user.id, now - UNDO_WINDOW]);
  if (!r.rowCount) throw new GameError('This bet can no longer be undone.', 409);
}

const validPos = p => p && [p.lat, p.lon, p.accuracy].every(Number.isFinite)
  && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && p.accuracy >= 0;

// Checks in at the stop. The position comes from the phone; the stop, the bus times and
// the clock come from the server. Returns { result, bet, player, rewards, badges } with result as Core.checkIn's.
export async function checkIn(db, feeds, user, betId, pos, now, { key, random } = {}) {
  if (!validPos(pos)) throw new GameError('Bad position.');
  const row = (await db.query('SELECT * FROM bets WHERE id = $1 AND user_id = $2', [betId, user.id])).rows[0];
  if (!row) throw new GameError('No such bet.', 404);
  const d = toBet(row).status === 'open' ? await latest(feeds, toBet(row), key) : null;
  return db.tx(async t => {
    const player = await lockPlayer(t, user);
    // Two players at the same stop: one at a time, so only one can be first.
    await t.query('SELECT pg_advisory_xact_lock(hashtext($1))', [row.departure_id]);
    const r = (await t.query('SELECT * FROM bets WHERE id = $1 AND user_id = $2', [betId, user.id])).rows[0];
    if (!r) throw new GameError('No such bet.', 404);
    const bet = toBet(r);
    if (bet.status !== 'open') throw new GameError('This bet is already settled.', 409);
    let result, rewards = [], badges = [];
    if (d?.cancelled) {
      Core.settle(player, bet, 'void', now);
      result = { ok: false, reason: 'cancelled' };
    } else {
      applyLatest(bet, d);
      result = Core.checkIn(bet, { lat: pos.lat, lon: pos.lon, accuracy: pos.accuracy }, now);
      if (result.ok) Core.settle(player, bet, 'won', now);
      else if (result.reason === 'late') Core.settle(player, bet, 'lost', now);
    }
    await save(t, user, player, bet);
    if (result.ok) {
      const ctx = await rewardContext(t, user);
      ({ rewards, badges } = rewardCatch({ ...ctx, player, bet, first: await isFirst(t, user, bet), now, random }));
      for (const x of rewards)
        await t.query('INSERT INTO rewards (user_id, key, kind, points, at) VALUES ($1,$2,$3,$4,$5)', [user.id, x.key, x.kind, x.points, now]);
      await saveBadges(t, user, badges, now);
      await savePlayer(t, user, player);
    }
    return { result, bet: publicBet(bet), player, rewards, badges };
  });
}

// Did this player check in before anyone else who bet on the same bus? Alone on it does not count.
async function isFirst(t, user, bet) {
  const others = (await t.query("SELECT status FROM bets WHERE departure_id = $1 AND user_id <> $2 AND status IN ('open', 'won')",
    [bet.id, user.id])).rows;
  return others.length > 0 && others.every(o => o.status === 'open');
}

// How many other players have an open bet on each bus at a stop. Numbers only: who they are,
// and so who will be standing at that stop, is nobody's business.
export async function crowd(db, user, city, stopId, now) {
  const rows = (await db.query(
    `SELECT departure_id, COUNT(*) AS n FROM bets
     WHERE status = 'open' AND city = $1 AND stop->>'id' = $2 AND user_id <> $3 AND scheduled > $4 GROUP BY departure_id`,
    [city, stopId, user.id, now])).rows;
  return Object.fromEntries(rows.map(r => [r.departure_id, Number(r.n)]));
}

// Leaderboards. scope: 'week' (this week), 'city' (this week, one city) or 'all' (all time).
// Weekly boards count points from buses only; all-time also includes quests and tickets.
export async function leaderboard(db, user, { scope = 'all', city, now, limit = 20 } = {}) {
  const entry = r => ({ rank: Number(r.rank), name: displayName(r), avatar: avatarOf(r), points: Number(r.points), wins: Number(r.wins), me: r.user_id === user.id });
  const board = async (table, params) => (await db.query(
    `WITH board AS (${table}), ranked AS (SELECT *, RANK() OVER (ORDER BY points DESC) AS rank FROM board)
     SELECT r.*, p.nick, p.name, p.avatar FROM ranked r JOIN players p USING (user_id)
     WHERE rank <= ${Number(limit)} OR user_id = $1 ORDER BY points DESC, wins DESC, user_id`, [user.id, ...params])).rows.map(entry);
  const split = rows => ({ top: rows.slice(0, limit), me: rows.find(e => e.me) || null });
  if (scope === 'all') return split(await board('SELECT user_id, points, wins FROM players WHERE wins > 0', []));

  const week = weekOf(now), inCity = scope === 'city' && city;
  const between = (from, to) => board(
    `SELECT user_id, SUM(COALESCE(won, 0)) AS points, COUNT(*) FILTER (WHERE status = 'won') AS wins FROM bets
     WHERE status IN ('won', 'lost') AND settled >= $2 AND settled < $3 ${inCity ? 'AND city = $4' : ''}
     GROUP BY user_id HAVING COUNT(*) FILTER (WHERE status = 'won') > 0`, [from, to, ...(inCity ? [city] : [])]);
  const lastWeek = weekOf(week.starts - 86400);
  return { ...split(await between(week.starts, week.ends)), ends: week.ends,
    champions: (await between(lastWeek.starts, lastWeek.ends)).filter(e => e.rank <= 3).slice(0, 3) };
}
