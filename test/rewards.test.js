import test from 'node:test';
import assert from 'node:assert';
import * as Core from '../lib/core.js';
import { addDays, dayOf, local, startOfDay, weekOf } from '../lib/calendar.js';
import { questProgress, questsFor } from '../lib/quests.js';
import { drawTicket, rewardCatch } from '../lib/rewards.js';
import { BADGES, badgeList, statsOf } from '../lib/badges.js';
import { nudges } from '../lib/nudges.js';
import { STOP, T, caught } from './helpers.js';

test('days and weeks follow Helsinki, through both clock changes', () => {
  assert.equal(dayOf(Date.parse('2026-12-22T22:30Z') / 1000), '2026-12-23');
  for (const d of ['2026-03-29', '2026-03-30', '2026-10-25', '2026-10-26', '2026-07-01']) {
    const l = local(startOfDay(d));
    assert.deepEqual([l.day, l.minute], [d, 0]);
  }
  const w = weekOf(Date.parse('2026-03-29T20:00Z') / 1000); // Sunday 23:00, the week summer time starts
  assert.equal(w.day, '2026-03-23');
  assert.equal(w.ends - w.starts, 7 * 86400 - 3600);
});

test('three quests a day, one per difficulty, and they change', () => {
  const days = Array.from({ length: 30 }, (_, i) => addDays('2026-01-01', i));
  for (const d of days) assert.equal(new Set(questsFor(d).map(q => q.id)).size, 3);
  assert.ok(new Set(days.map(d => questsFor(d).map(q => q.id).join())).size > 5);
});

test('quest progress counts only today, and "new" means new before that catch', () => {
  const find = id => { for (let i = 0; ; i++) { const d = addDays(dayOf(T), i); if (questsFor(d).some(q => q.id === id)) return i; } };
  const at = (id, n, extra) => { const s = find(id) * 86400; return caught({ settled: T + s + n, scheduled: T + s, expected: T + s + 500, ...extra }); };
  const on = (id, list) => questProgress(dayOf(T + find(id) * 86400), list, { favorites: new Set(['S1']) }).find(q => q.id === id);
  assert.equal(on('three', [at('three', 1), at('three', 2), caught({ settled: T - 86400 * 9 })]).progress, 2);
  assert.ok(on('three', [1, 2, 3, 4].map(n => at('three', n))).done);
  assert.ok(on('newline', [at('newline', 1)]).done);
  assert.ok(!on('newline', [caught({ settled: T - 86400 * 9 }), at('newline', 1)]).done);
  assert.ok(on('favorite', [at('favorite', 1)]).done);
  assert.ok(!on('favorite', [at('favorite', 1, { stop: { ...STOP, id: 'other' } })]).done);
});

test('a catch is rewarded once: ticket, quests and badges are not given twice', () => {
  const player = { ...Core.newPlayer(), wins: 1, best: 1 }, have = new Set(), bet = caught();
  const args = { player, bet, caught: [bet], have, now: T, random: () => 0 };
  const first = rewardCatch({ ...args, earned: [] });
  assert.deepEqual(first.badges, ['first']);
  assert.equal(first.rewards[0].kind, 'ticket');
  assert.equal(player.points, first.rewards.reduce((n, r) => n + r.points, 0));
  const again = rewardCatch({ ...args, earned: first.badges });
  assert.deepEqual(again, { rewards: [], badges: [] });
});

test('tickets always pay something', () => {
  const seen = new Set(Array.from({ length: 1000 }, (_, i) => drawTicket(() => i / 1000)));
  assert.deepEqual([...seen].sort((a, b) => a - b), [5, 10, 25, 50, 100]);
  assert.equal(drawTicket(() => 0.9999999), 100);
});

test('badges: every one reads a real statistic, and earned ones stay', () => {
  const stats = statsOf(Core.newPlayer(), []);
  for (const b of BADGES) assert.ok(b.stat in stats, b.id);
  assert.equal(new Set(BADGES.map(b => b.id)).size, BADGES.length);
  assert.ok(badgeList(stats).every(b => !b.got));
  assert.ok(badgeList(stats, ['night']).find(b => b.id === 'night').got);
  const s = statsOf({ ...Core.newPlayer(), wins: 3 }, [1, 2, 3].map(n => caught({ settled: T + n })));
  assert.equal(s.inDay, 3);
  assert.equal(s.stops, 1);
});

test('the coach puts the most pressing thing first', () => {
  const player = { ...Core.newPlayer(), wins: 5, dayStreak: 4, lastDay: addDays(dayOf(T), -1) };
  const base = { now: T, player, bets: [], favorites: [{ city: 'foli', stop: STOP }] };
  assert.equal(nudges(base)[0].id, 'streak');
  assert.equal(nudges({ ...base, pos: { lat: STOP.lat, lon: STOP.lon } })[0].id, 'near-S1');
  const open = caught({ id: 9, status: 'open', settled: null, expected: T + 300, scheduled: T + 300 });
  assert.equal(nudges({ ...base, bets: [open] })[0].id, 'open-9');
  assert.ok(!nudges({ ...base, bets: [open] }).some(n => n.id === 'streak'));
  const far = { lat: STOP.lat + 0.012, lon: STOP.lon }; // about 1.3 km: 22 minutes on foot
  assert.equal(nudges({ ...base, pos: far, bets: [{ ...open, expected: T + 1500, scheduled: T + 1500 }] })[0].id, 'leave-9');
  const rivals = [{ code: 'X', name: 'Derby', state: 'on', metric: 'points', table: [{ name: 'Bo', score: 90 }, { name: 'Me', score: 60, me: true }] }];
  assert.match(nudges({ ...base, competitions: rivals }).find(n => n.id === 'rival-X').title, /Bo is 30 points ahead/);
  assert.equal(nudges({ now: T, player: Core.newPlayer(), bets: [] })[0].id, 'start');
});
