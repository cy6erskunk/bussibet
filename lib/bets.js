// The game on the server: bets are placed, checked in and settled here, with the same
// rules (lib/core.js) the browser uses. Times come from the server clock and the feeds.
// `feeds` is lib/feeds.js, injectable for tests.
import * as Core from './core.js';
import { parseDepartureId } from './departures.js';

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
  settled: r.settled == null ? null : Number(r.settled), won: r.won, sprint: r.sprint,
});
const toPlayer = r => ({ points: r.points, streak: r.streak, best: r.best, wins: r.wins, losses: r.losses });
// What the browser gets: `id` is the bet's own id; `departureId` matches the departure list.
export const publicBet = b => ({ ...b, id: b.key, departureId: b.id, key: undefined });

async function lockPlayer(t, user) {
  await t.query(
    `INSERT INTO players (user_id, name) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET name = COALESCE(EXCLUDED.name, players.name)`,
    [user.id, user.name || null]);
  return toPlayer((await t.query('SELECT * FROM players WHERE user_id = $1 FOR UPDATE', [user.id])).rows[0]);
}

async function save(t, user, player, bet) {
  await t.query('UPDATE players SET points=$2, streak=$3, best=$4, wins=$5, losses=$6 WHERE user_id=$1',
    [user.id, player.points, player.streak, player.best, player.wins, player.losses]);
  await t.query('UPDATE bets SET status=$2, settled=$3, won=$4, sprint=$5, expected=$6, expected_dep=$7 WHERE id=$1',
    [bet.key, bet.status, bet.settled, bet.won ?? null, bet.sprint ?? null, bet.expected, bet.expectedDep]);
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
export async function placeBet(db, feeds, user, departureId, now, { key } = {}) {
  const ref = parseDepartureId(departureId);
  if (!ref) throw new GameError('Unknown bus.');
  const { stop, departures } = await feeds.departures(ref.city, ref.stopId, { from: ref.scheduled - 60, key });
  const dep = departures.find(d => d.id === departureId);
  if (!dep) throw new GameError('That bus is no longer listed. Refresh the stop and try again.', 409);
  if (dep.cancelled) throw new GameError('That bus is cancelled.', 409);
  return db.tx(async t => {
    await lockPlayer(t, user);
    const mine = (await t.query("SELECT * FROM bets WHERE user_id = $1 AND (status = 'open' OR departure_id = $2)",
      [user.id, departureId])).rows.map(toBet);
    const err = Core.validateBet(mine, dep, now);
    if (err) throw new GameError(err, 409);
    const lead = dep.scheduled - now;
    const row = (await t.query(
      `INSERT INTO bets (user_id, departure_id, city, stop, line, headsign, scheduled, expected, expected_dep, lead, points, placed)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [user.id, dep.id, ref.city, JSON.stringify(stop), dep.line, dep.headsign, dep.scheduled, dep.expected,
        dep.expectedDep ?? null, lead, Core.basePoints(lead), now])).rows[0];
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
// the clock come from the server. Returns { result, bet, player } with result as Core.checkIn's.
export async function checkIn(db, feeds, user, betId, pos, now, { key } = {}) {
  if (!validPos(pos)) throw new GameError('Bad position.');
  const row = (await db.query('SELECT * FROM bets WHERE id = $1 AND user_id = $2', [betId, user.id])).rows[0];
  if (!row) throw new GameError('No such bet.', 404);
  const d = toBet(row).status === 'open' ? await latest(feeds, toBet(row), key) : null;
  return db.tx(async t => {
    const player = await lockPlayer(t, user);
    const r = (await t.query('SELECT * FROM bets WHERE id = $1 AND user_id = $2', [betId, user.id])).rows[0];
    const bet = toBet(r);
    if (bet.status !== 'open') throw new GameError('This bet is already settled.', 409);
    let result;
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
    return { result, bet: publicBet(bet), player };
  });
}

// Top players by points, plus the asking player's own rank. Shows display names only.
export async function leaderboard(db, user, limit = 20) {
  const top = (await db.query(
    `SELECT user_id, name, points, best, wins, RANK() OVER (ORDER BY points DESC) AS rank
     FROM players WHERE wins > 0 ORDER BY points DESC, wins DESC, user_id LIMIT $1`, [limit])).rows;
  const entry = r => ({ rank: Number(r.rank), name: r.name || 'Player', points: r.points, best: r.best, wins: r.wins, me: r.user_id === user.id });
  const me = (await db.query(
    `SELECT p.*, (SELECT COUNT(*) + 1 FROM players o WHERE o.points > p.points AND o.wins > 0) AS rank
     FROM players p WHERE p.user_id = $1 AND p.wins > 0`, [user.id])).rows[0];
  return { top: top.map(entry), me: me ? entry(me) : null };
}
