import test from 'node:test';
import assert from 'node:assert';
import * as C from '../lib/core.js';
const stop = { id: '1', lat: 60.43497, lon: 22.21966 };
const bet = () => ({ id: 'a', stop, scheduled: 10000, expected: 10000, expectedDep: 10020, points: 40, status: 'open', lead: 600 });
const at = { lat: 60.43497, lon: 22.21966, accuracy: 10 };

test('earlier bets pay more; too late pays nothing', () => {
  assert.equal(C.basePoints(60), 0);
  assert.ok(C.basePoints(300) < C.basePoints(3600) && C.basePoints(3600) < C.basePoints(86400));
});
test('check-in needs right place and time', () => {
  assert.ok(C.checkIn(bet(), at, 9900).ok);
  assert.equal(C.checkIn(bet(), { ...at, lat: 60.44 }, 9900).reason, 'far');
  assert.equal(C.checkIn(bet(), at, 9000).reason, 'early');
  assert.equal(C.checkIn(bet(), at, 10100).reason, 'late');
  assert.equal(C.checkIn(bet(), { ...at, accuracy: 500 }, 9900).reason, 'accuracy');
});
test('a delayed bus moves the window', () => assert.ok(C.checkIn({ ...bet(), expected: 10500 }, at, 10400).ok));
test('settling: streak, sprint bonus, no double pay, miss resets', () => {
  const p = { points: 0, streak: 2, best: 2, wins: 0, losses: 0 }, b = bet();
  assert.equal(C.settle(p, b, 'won', 9970), 63);
  assert.equal(C.settle(p, b, 'won', 9970), 0);
  assert.equal(p.streak, 3);
  C.settle(p, bet(), 'lost', 10100);
  assert.equal(p.streak, 0);
});
test('bet limits', () => {
  assert.ok(C.validateBet([], { id: 'x', scheduled: 1100 }, 1000));
  assert.equal(C.validateBet([], { id: 'x', scheduled: 2000 }, 1000), null);
  assert.ok(C.validateBet([bet()], { id: 'b', scheduled: 10100 }, 1000));
});
test('stops in a map area: only those inside, closest to the middle first, capped', () => {
  const area = { south: 60, west: 22, north: 60.2, east: 22.2 };
  const stops = [{ id: 'edge', lat: 60.01, lon: 22.01 }, { id: 'mid', lat: 60.1, lon: 22.1 }, { id: 'out', lat: 61, lon: 22.1 }];
  assert.deepEqual(C.stopsInArea(stops, area).stops.map(s => s.id), ['mid', 'edge']);
  assert.deepEqual(C.stopsInArea(stops, area, 1), { stops: [stops[1]], more: true });
});

const day = n => 1_800_000_000 + n * 86400;
const play = (p, n) => C.settle(p, { ...bet(), status: 'open' }, 'won', day(n));
test('daily streak: once a day, a shield every 7 days, which covers a missed day', () => {
  const p = C.newPlayer();
  for (let i = 0; i < 7; i++) { play(p, i); play(p, i); }
  assert.deepEqual([p.dayStreak, p.shields], [7, 1]);
  assert.deepEqual(C.dayStreak(p, day(6)), { days: 7, today: true, atRisk: false });
  assert.equal(C.dayStreak(p, day(7)).atRisk, true);
  play(p, 8);                                  // missed day 7: the shield covers it
  assert.deepEqual([p.dayStreak, p.shields], [8, 0]);
  assert.equal(C.dayStreak(p, day(10)).days, 0); // missed day 9 with no shield left
  play(p, 10);
  assert.deepEqual([p.dayStreak, p.bestDays], [1, 8]);
});
test('daily double: twice the payout; a miss costs the stake but never more than you have', () => {
  const p = { ...C.newPlayer(), points: 30 };
  C.settle(p, { ...bet(), double: true }, 'lost', 20000);
  assert.equal(p.points, 0);
  const b = { ...bet(), double: true };
  C.settle(p, b, 'won', 9500);
  assert.equal(b.won, 80);
});
test('leave in time to walk there, and never less than 10 minutes before', () => {
  assert.equal(C.leaveAt(10000, 0), 9400);
  assert.equal(C.leaveAt(10000, 1200), 10000 - 1380);
});
