// Test helpers: an in-memory Postgres (PGlite) behind the same { query, tx } interface
// as lib/db.js, with the real migrations applied, and a fake feed.
import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';
import { migrate } from '../lib/db.js';
import { FeedError } from '../lib/feeds.js';

const wrap = q => ({
  async query(text, params) {
    if (params?.length) { const r = await q.query(text, params); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; }
    const rs = await q.exec(text), r = rs[rs.length - 1] || { rows: [] };
    return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
  },
});

// One database per test file, emptied for each test: starting Postgres takes seconds.
let shared;
export async function testDb() {
  shared ??= (async () => {
    const pg = new PGlite();
    const db = { ...wrap(pg), tx: fn => pg.transaction(t => fn(wrap(t))) };
    const dir = new URL('../db/migrations/', import.meta.url);
    const names = (await readdir(dir)).filter(n => n.endsWith('.sql'));
    await migrate(db, await Promise.all(names.map(async n => [n, await readFile(new URL(n, dir), 'utf8')])));
    return db;
  })();
  const db = await shared;
  await db.query('TRUNCATE players, bets, competitions, competition_members, nudges RESTART IDENTITY CASCADE');
  return db;
}

// A stop and a fake feed whose departures can be changed between calls.
export const STOP = { id: 'S1', name: 'Kauppatori', code: '1', lat: 60.4518, lon: 22.2666 };
export function fakeFeed(list) {
  const feed = {
    list, down: false, calls: 0,
    async departures(city, stopId) {
      feed.calls++;
      if (feed.down) throw new FeedError('Could not reach the bus data service.');
      if (stopId !== STOP.id) throw new FeedError('Unknown stop.');
      return { stop: STOP, departures: feed.list };
    },
  };
  return feed;
}
export const dep = (scheduled, extra = {}) => ({
  id: `foli|S1|trip${scheduled}|${scheduled}`, line: '7', headsign: 'Harbour',
  scheduled, expected: scheduled, expectedDep: scheduled + 20, live: true, cancelled: false, ...extra,
});
export const AT_STOP = { lat: STOP.lat, lon: STOP.lon, accuracy: 10 };

// A caught bet as the rules see it. T is a Friday noon in Helsinki.
export const T = 1_800_000_000 - 1_800_000_000 % 86400 + 10 * 3600;
export const caught = (extra = {}) => ({ id: `foli|S1|t|${extra.settled ?? T}`, city: 'foli', line: '7', stop: STOP, status: 'won',
  scheduled: T, expected: T, settled: T - 100, lead: 1200, points: 58, won: 58, sprint: false, ...extra });
