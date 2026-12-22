// Playing against each other: crews (weekly table, no end), races (a set time, many players)
// and duels (two players). Scores come straight from settled bets, so there is nothing to keep in step.
// Quests and tickets do not count here: they are not equal for everyone.
import { randomInt } from 'node:crypto';
import { GameError, avatarOf, displayName, lockPlayer } from './bets.js';
import { weekOf } from './calendar.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const LIMITS = { crew: 30, race: 20, duel: 2 };
const MAX_JOINED = { crew: 5, race: 5, duel: 5 };
export const HOURS = [24, 72, 168];
const SHOW_FINISHED = 7 * 86400;

const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const cleanName = (s, max = 24) => String(s ?? '').normalize('NFC').replace(/[\p{C}\u2028\u2029]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max);

async function checkRoom(t, user, mode) {
  const { n } = (await t.query(
    `SELECT COUNT(*) AS n FROM competition_members m JOIN competitions c ON c.id = m.competition_id
     WHERE m.user_id = $1 AND c.mode = $2 AND NOT c.finished`, [user.id, mode])).rows[0];
  if (Number(n) >= MAX_JOINED[mode]) throw new GameError(`You are already in ${MAX_JOINED[mode]} ${mode}s. Leave or finish one first.`, 409);
}
const addMember = (t, id, user, now) =>
  t.query('INSERT INTO competition_members (competition_id, user_id, joined) VALUES ($1, $2, $3)', [id, user.id, now]);

async function insert(t, user, { mode, name, metric, hours, open = false }, now) {
  const starts = mode === 'race' ? now : null;
  const c = (await t.query(
    `INSERT INTO competitions (code, mode, name, metric, hours, starts, ends, open, created_by, created)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [newCode(), mode, name, metric, mode === 'crew' ? null : hours, starts, starts && starts + hours * 3600, open, user.id, now])).rows[0];
  await addMember(t, c.id, user, now);
  return c;
}

export async function createCompetition(db, user, { mode, name, metric = 'points', hours = 72 }, now) {
  if (!LIMITS[mode]) throw new GameError('Unknown kind of competition.');
  if (!['points', 'catches'].includes(metric)) throw new GameError('Unknown way of scoring.');
  if (mode !== 'crew' && !HOURS.includes(hours)) throw new GameError('Unknown length.');
  name = cleanName(name) || { crew: 'My crew', race: 'Bus race', duel: 'Duel' }[mode];
  return db.tx(async t => {
    await lockPlayer(t, user);
    await checkRoom(t, user, mode);
    return { code: (await insert(t, user, { mode, name, metric, hours }, now)).code };
  });
}

async function join(t, user, c, now) {
  const members = (await t.query('SELECT user_id FROM competition_members WHERE competition_id = $1', [c.id])).rows;
  if (members.some(m => m.user_id === user.id)) return;
  if (c.finished || c.ends && Number(c.ends) <= now) throw new GameError('This competition is over.', 409);
  if (members.length >= LIMITS[c.mode]) throw new GameError(c.mode === 'duel' ? 'This duel already has two players.' : 'This one is full.', 409);
  await checkRoom(t, user, c.mode);
  await addMember(t, c.id, user, now);
  if (c.mode === 'duel')
    await t.query('UPDATE competitions SET starts = $2, ends = $3, open = false WHERE id = $1', [c.id, now, now + c.hours * 3600]);
}
const byCode = async (t, code, lock = '') => {
  const c = (await t.query(`SELECT * FROM competitions WHERE code = $1 ${lock}`, [String(code).toUpperCase()])).rows[0];
  if (!c) throw new GameError('No competition with that code.', 404);
  return c;
};

export async function joinCompetition(db, user, code, now) {
  return db.tx(async t => {
    await lockPlayer(t, user);
    const c = await byCode(t, code, 'FOR UPDATE');
    await join(t, user, c, now);
    return { code: c.code, mode: c.mode };
  });
}

// Pairs the player with whoever has waited longest, or puts them in the queue. Returns { code, matched, rival? }.
export async function quickDuel(db, user, now) {
  return db.tx(async t => {
    await lockPlayer(t, user);
    // One at a time, or two players arriving together would both queue and never meet.
    await t.query("SELECT pg_advisory_xact_lock(hashtext('quick duel'))");
    const c = (await t.query('SELECT * FROM competitions WHERE open AND NOT finished AND created_by <> $1 AND created > $2 ORDER BY created LIMIT 1 FOR UPDATE',
      [user.id, now - 7 * 86400])).rows[0];
    const mine = (await t.query('SELECT id, code FROM competitions WHERE created_by = $1 AND open AND NOT finished', [user.id])).rows[0];
    if (!c && mine) {
      await t.query('UPDATE competitions SET created = $2 WHERE id = $1', [mine.id, now]);
      return { code: mine.code, matched: false };
    }
    if (mine) await t.query('DELETE FROM competitions WHERE id = $1', [mine.id]);
    await checkRoom(t, user, 'duel');
    if (!c) return { code: (await insert(t, user, { mode: 'duel', name: 'Quick duel', metric: 'points', hours: 72, open: true }, now)).code, matched: false };
    await join(t, user, c, now);
    return { code: c.code, matched: true, rival: c.created_by };
  });
}

// Leaving a duel that has begun forfeits it: the other player wins at once.
export async function leaveCompetition(db, user, code, now) {
  return db.tx(async t => {
    const c = await byCode(t, code, 'FOR UPDATE');
    if (c.finished) throw new GameError('This competition is over.', 409);
    if (c.mode === 'duel' && c.starts) {
      const me = (await t.query('SELECT 1 FROM competition_members WHERE competition_id = $1 AND user_id = $2', [c.id, user.id])).rows[0];
      if (!me) throw new GameError('You are not in this competition.', 404);
      const scores = await scoresOf(t, [c], now);
      await finish(t, c, scores.get(Number(c.id)).map(e => ({ ...e, forfeit: e.id === user.id })), now);
      return;
    }
    const r = await t.query('DELETE FROM competition_members WHERE competition_id = $1 AND user_id = $2', [c.id, user.id]);
    if (!r.rowCount) throw new GameError('You are not in this competition.', 404);
    await t.query('DELETE FROM competitions c WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM competition_members m WHERE m.competition_id = c.id)', [c.id]);
  });
}

// Standings for several competitions in one query: Map of id -> members, best first.
async function scoresOf(t, list, now, { lastWeek = false } = {}) {
  const thisWeek = weekOf(now), week = lastWeek ? weekOf(thisWeek.starts - 86400) : thisWeek;
  const out = new Map(list.map(c => [Number(c.id), []]));
  if (!list.length) return out;
  const rows = (await t.query(
    `SELECT m.competition_id, m.user_id, m.joined, m.final_rank, m.final_score, c.metric, c.finished, p.name, p.nick, p.avatar,
       COALESCE(SUM(b.won), 0) AS points, COUNT(b.id) FILTER (WHERE b.status = 'won') AS catches
     FROM competition_members m JOIN competitions c ON c.id = m.competition_id JOIN players p ON p.user_id = m.user_id
     LEFT JOIN bets b ON b.user_id = m.user_id AND b.status IN ('won', 'lost')
       AND b.settled >= CASE WHEN c.mode = 'crew' THEN $2 ELSE COALESCE(c.starts, 9999999999) END
       AND b.settled < CASE WHEN c.mode = 'crew' THEN $3 ELSE COALESCE(c.ends, 0) END
     WHERE m.competition_id = ANY($1::bigint[])
     GROUP BY m.competition_id, m.user_id, m.joined, m.final_rank, m.final_score, c.metric, c.finished, p.name, p.nick, p.avatar`,
    [list.map(c => Number(c.id)), week.starts, week.ends])).rows;
  for (const r of rows) out.get(Number(r.competition_id)).push({
    id: r.user_id, name: displayName(r), avatar: avatarOf(r), joined: Number(r.joined), catches: Number(r.catches),
    score: r.finished && r.final_score != null ? r.final_score : Number(r.metric === 'catches' ? r.catches : r.points), rank: r.final_rank,
  });
  for (const table of out.values()) {
    table.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || b.score - a.score || a.joined - b.joined);
    for (const e of table) e.rank ??= 1 + table.filter(x => x.score > e.score).length;
  }
  return out;
}

// Writes the final table. A win needs a score above zero and someone to beat; a tie at the top wins for all of them.
async function finish(t, c, table, now) {
  const done = await t.query('UPDATE competitions SET finished = true, ends = LEAST(ends, $2) WHERE id = $1 AND NOT finished RETURNING id', [c.id, now]);
  if (!done.rowCount) return;
  const playing = table.filter(e => !e.forfeit);
  for (const e of table) {
    const rank = e.forfeit ? table.length : 1 + playing.filter(x => x.score > e.score).length;
    const won = !e.forfeit && rank === 1 && table.length > 1 && (e.score > 0 || table.some(x => x.forfeit));
    await t.query('UPDATE competition_members SET final_score = $3, final_rank = $4, won = $5 WHERE competition_id = $1 AND user_id = $2', [c.id, e.id, e.score, rank, won]);
    if (won) await t.query('UPDATE players SET race_wins = race_wins + 1 WHERE user_id = $1', [e.id]);
  }
}

// Finishes races and duels whose time is up. Safe to call as often as you like.
export async function finishDue(db, now) {
  const due = (await db.query('SELECT * FROM competitions WHERE NOT finished AND ends <= $1 LIMIT 50', [now])).rows;
  // One that fails (say, two servers finishing overlapping races at once) is picked up again next time.
  for (const c0 of due) await db.tx(async t => {
    const c = (await t.query('SELECT * FROM competitions WHERE id = $1 FOR UPDATE', [c0.id])).rows[0];
    if (c && !c.finished) await finish(t, c, (await scoresOf(t, [c], now)).get(Number(c.id)), now);
  }).catch(e => console.error('could not finish competition', c0.id, e.message));
}

// Results nobody has been told about yet, each handed out once. Kept apart from finishing, because
// whoever happens to open the app first finishes a race for everyone in it.
export async function resultsToAnnounce(db, now) {
  return (await db.query(
    `WITH over AS (UPDATE competitions SET announced = true WHERE finished AND NOT announced AND ends > $1 RETURNING id, code, name)
     SELECT o.code, o.name, m.user_id AS user, m.final_rank AS rank, m.won, p.prefs, COUNT(*) OVER (PARTITION BY o.id)::int AS of
     FROM over o JOIN competition_members m ON m.competition_id = o.id JOIN players p ON p.user_id = m.user_id`, [now - 86400])).rows;
}

const summary = (c, now) => ({
  code: c.code, mode: c.mode, name: c.name, metric: c.metric, hours: c.hours, open: c.open,
  starts: c.starts && Number(c.starts), ends: c.mode === 'crew' ? weekOf(now).ends : c.ends && Number(c.ends),
  state: c.finished ? 'over' : c.mode === 'duel' && !c.starts ? 'waiting' : 'on',
});

export async function listCompetitions(db, user, now) {
  await finishDue(db, now);
  const list = (await db.query(
    `SELECT c.* FROM competitions c JOIN competition_members m ON m.competition_id = c.id
     WHERE m.user_id = $1 AND (NOT c.finished OR c.ends > $2) ORDER BY c.finished, c.ends NULLS LAST, c.id DESC`,
    [user.id, now - SHOW_FINISHED])).rows;
  const scores = await scoresOf(db, list, now);
  const crews = list.filter(c => c.mode === 'crew'), before = await scoresOf(db, crews, now, { lastWeek: true });
  return list.map(c => {
    const strip = ({ id, joined, ...e }) => ({ ...e, me: id === user.id });
    const champion = before.get(Number(c.id))?.[0];
    return { ...summary(c, now), table: scores.get(Number(c.id)).map(strip), champion: champion?.score > 0 ? strip(champion) : null };
  });
}

// What an invite shows before joining.
export async function peek(db, user, code, now) {
  const c = await byCode(db, code);
  const members = (await db.query('SELECT p.* FROM competition_members m JOIN players p USING (user_id) WHERE m.competition_id = $1 ORDER BY m.joined', [c.id])).rows;
  return { ...summary(c, now), players: members.map(r => ({ name: displayName(r), avatar: avatarOf(r) })), joined: members.some(m => m.user_id === user.id),
    full: members.length >= LIMITS[c.mode] };
}

// What crewmates have been catching: line and points, never the stop.
export async function crewFeed(db, user, now, limit = 15) {
  const rows = (await db.query(
    `SELECT b.line, b.won, b.sprint, b.double, b.settled, p.user_id, p.name, p.nick, p.avatar FROM bets b JOIN players p ON p.user_id = b.user_id
     WHERE b.status = 'won' AND b.settled > $2 AND b.user_id IN (
       SELECT o.user_id FROM competition_members m JOIN competitions c ON c.id = m.competition_id AND c.mode = 'crew'
       JOIN competition_members o ON o.competition_id = c.id WHERE m.user_id = $1)
     ORDER BY b.settled DESC LIMIT $3`, [user.id, now - 3 * 86400, limit])).rows;
  return rows.map(r => ({ name: displayName(r), avatar: avatarOf(r), me: r.user_id === user.id, line: r.line, points: r.won,
    sprint: r.sprint, double: r.double, at: Number(r.settled) }));
}
