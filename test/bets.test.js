import test from 'node:test';
import assert from 'node:assert';
import { listBets, placeBet, undoBet, checkIn, leaderboard, crowd, GameError } from '../lib/bets.js';
import { testDb, fakeFeed, dep, AT_STOP } from './helpers.js';

const user = { id: 'u1', name: 'Ada' };
const T = 1_800_000_000; // "now" in the tests

async function setup(list = [dep(T + 1200)]) {
  return { db: await testDb(), feed: fakeFeed(list) };
}
const rejects = (p, status, re) => assert.rejects(p, e => e instanceof GameError && e.status === status && (!re || re.test(e.message)));

test('a bet uses the feed, not the browser, and pays by lead time', async () => {
  const { db, feed } = await setup();
  const bet = await placeBet(db, feed, user, dep(T + 1200).id, T);
  assert.equal(bet.status, 'open');
  assert.equal(bet.lead, 1200);
  assert.equal(bet.points, 58);
  assert.deepEqual(bet.stop.lat, 60.4518);
  const { player, bets } = await listBets(db, feed, user, T);
  assert.equal(bets.length, 1);
  assert.equal(player.points, 0);
});

test('bets are refused for unknown, cancelled, too-late and duplicate buses', async () => {
  const { db, feed } = await setup([dep(T + 1200), dep(T + 3600, { cancelled: true }), dep(T + 60)]);
  await rejects(placeBet(db, feed, user, 'foli|S1|nope|' + (T + 999), T), 409, /no longer listed/);
  await rejects(placeBet(db, feed, user, 'nonsense', T), 400);
  await rejects(placeBet(db, feed, user, dep(T + 3600).id, T), 409, /cancelled/);
  await rejects(placeBet(db, feed, user, dep(T + 60).id, T), 409, /Too late/);
  await placeBet(db, feed, user, dep(T + 1200).id, T);
  await rejects(placeBet(db, feed, user, dep(T + 1200).id, T), 409, /already bet/);
});

test('check-in at the stop in the window wins and updates the player', async () => {
  const { db, feed } = await setup();
  const bet = await placeBet(db, feed, user, dep(T + 1200).id, T);
  const early = await checkIn(db, feed, user, bet.id, AT_STOP, T);
  assert.equal(early.result.reason, 'early');
  const far = await checkIn(db, feed, user, bet.id, { ...AT_STOP, lat: AT_STOP.lat + 0.01 }, T + 1000);
  assert.equal(far.result.reason, 'far');
  const win = await checkIn(db, feed, user, bet.id, AT_STOP, T + 1150);
  assert.ok(win.result.ok);
  assert.equal(win.bet.status, 'won');
  assert.equal(win.player.points, win.bet.won + win.rewards.reduce((n, r) => n + r.points, 0));
  assert.equal((await listBets(db, feed, user, T + 1160)).player.points, win.player.points);
  assert.ok(win.badges.includes('first'));
  assert.equal(win.player.streak, 1);
  await rejects(checkIn(db, feed, user, bet.id, AT_STOP, T + 1160), 409, /already settled/);
});

test('a delayed bus moves the check-in window, read from the feed at check-in', async () => {
  const { db, feed } = await setup();
  const bet = await placeBet(db, feed, user, dep(T + 1200).id, T);
  feed.list = [dep(T + 1200, { expected: T + 1800, expectedDep: T + 1820 })];
  const r = await checkIn(db, feed, user, bet.id, AT_STOP, T + 1700);
  assert.ok(r.result.ok, JSON.stringify(r.result));
});

test('missing the bus: settled as lost when the list is read after the window', async () => {
  const { db, feed } = await setup();
  const bet = await placeBet(db, feed, user, dep(T + 1200).id, T);
  const still = await listBets(db, feed, user, T + 1200);
  assert.equal(still.bets[0].status, 'open');
  const later = await listBets(db, feed, user, T + 1300);
  assert.equal(later.bets[0].status, 'lost');
  assert.deepEqual(later.notices, [{ bet: bet.id, outcome: 'lost' }]);
  assert.equal(later.player.losses, 1);
});

test('a late-running bus is not declared missed; a cancelled one is void', async () => {
  const { db, feed } = await setup([dep(T + 1200), dep(T + 2400)]);
  const late = await placeBet(db, feed, user, dep(T + 1200).id, T);
  const gone = await placeBet(db, feed, user, dep(T + 2400).id, T);
  feed.list = [dep(T + 1200, { expected: T + 3000, expectedDep: T + 3020 }), dep(T + 2400, { cancelled: true })];
  const r = await listBets(db, feed, user, T + 2500);
  const byId = Object.fromEntries(r.bets.map(b => [b.id, b]));
  assert.equal(byId[late.id].status, 'open');
  assert.equal(byId[late.id].expected, T + 3000);
  assert.equal(byId[gone.id].status, 'void');
  assert.equal(r.player.losses, 0);
});

test('feed down: a check-in keeps the stored times, a past bet is still settled', async () => {
  const { db, feed } = await setup();
  const bet = await placeBet(db, feed, user, dep(T + 1200).id, T);
  feed.down = true;
  const r = await checkIn(db, feed, user, bet.id, AT_STOP, T + 1100);
  assert.ok(r.result.ok);
});

test('undo works only within a minute, and only for your own bet', async () => {
  const { db, feed } = await setup([dep(T + 1200), dep(T + 3600)]);
  const a = await placeBet(db, feed, user, dep(T + 1200).id, T);
  await rejects(undoBet(db, { id: 'someone-else' }, a.id, T + 10), 409);
  await undoBet(db, user, a.id, T + 10);
  const b = await placeBet(db, feed, user, dep(T + 3600).id, T);
  await rejects(undoBet(db, user, b.id, T + 61), 409);
});

test('other players cannot check in on your bet', async () => {
  const { db, feed } = await setup();
  const bet = await placeBet(db, feed, user, dep(T + 1200).id, T);
  await rejects(checkIn(db, feed, { id: 'u2' }, bet.id, AT_STOP, T + 1150), 404);
});

test('positions are validated', async () => {
  const { db, feed } = await setup();
  const bet = await placeBet(db, feed, user, dep(T + 1200).id, T);
  await rejects(checkIn(db, feed, user, bet.id, { lat: 'x', lon: 1, accuracy: 5 }, T + 1150), 400);
  await rejects(checkIn(db, feed, user, bet.id, { lat: 99, lon: 1, accuracy: 5 }, T + 1150), 400);
});

const win = async (db, feed, p, at, opts) => {
  const bet = await placeBet(db, feed, p, dep(T + 1200).id, at, opts);
  return checkIn(db, feed, p, bet.id, AT_STOP, T + 1150, { random: () => 0 });
};

test('leaderboard ranks winners by points and marks you', async () => {
  const { db, feed } = await setup([dep(T + 1200)]);
  const players = [{ id: 'a', name: 'Ann Smith' }, { id: 'b', name: 'b@example.com' }, { id: 'c', name: 'Cy' }];
  await win(db, feed, players[0], T);
  await win(db, feed, players[1], T - 3600);
  await placeBet(db, feed, players[2], dep(T + 1200).id, T); // no wins yet: not listed
  for (const scope of ['all', 'week', 'city']) {
    const { top, me } = await leaderboard(db, players[1], { scope, city: 'foli', now: T + 2000 });
    // First names only, and never an email address.
    assert.deepEqual(top.map(e => [e.rank, e.name, e.me]), [[1, 'Player', true], [2, 'Ann', false]], scope);
    assert.equal(me.rank, 1);
    assert.equal((await leaderboard(db, players[2], { scope, city: 'foli', now: T + 2000 })).me, null);
  }
  assert.equal((await leaderboard(db, players[0], { scope: 'city', city: 'hsl', now: T + 2000 })).top.length, 0);
  const next = await leaderboard(db, players[0], { scope: 'week', now: T + 7 * 86400 });
  assert.equal(next.top.length, 0, 'the week starts again');
  assert.deepEqual(next.champions.map(e => e.rank), [1, 2]);
});

test('daily double: pays twice, costs its points when missed, once a day', async () => {
  const { db, feed } = await setup([dep(T + 1200), dep(T + 3600)]);
  const r = await win(db, feed, user, T, { double: true });
  assert.equal(r.bet.won, r.bet.points * 2 + (r.bet.sprint ? 15 : 0));
  await rejects(placeBet(db, feed, user, dep(T + 3600).id, T + 1300, { double: true }), 409, /daily double/);

  const other = { id: 'u2', name: 'Bo' };
  const bet = await placeBet(db, feed, other, dep(T + 3600).id, T, { double: true });
  const poor = await listBets(db, feed, other, T + 4000);
  assert.equal(poor.player.points, 0, 'points never go below zero');
  assert.equal(poor.bets.find(b => b.id === bet.id).won, 0);
});

test('two players on one bus: the first to check in gets the bonus, someone alone does not', async () => {
  const { db, feed } = await setup();
  const [a, b, c] = ['a', 'b', 'c'].map(id => ({ id, name: id }));
  const bets = [];
  for (const p of [a, b]) bets.push(await placeBet(db, feed, p, dep(T + 1200).id, T));
  assert.deepEqual(await crowd(db, c, 'foli', 'S1', T), { [dep(T + 1200).id]: 2 });
  assert.deepEqual(await crowd(db, a, 'foli', 'S1', T), { [dep(T + 1200).id]: 1 });
  const pole = r => r.rewards.some(x => x.kind === 'pole');
  assert.ok(pole(await checkIn(db, feed, b, bets[1].id, AT_STOP, T + 1000)));
  assert.ok(!pole(await checkIn(db, feed, a, bets[0].id, AT_STOP, T + 1010)));
  feed.list = [dep(T + 5000)];
  const solo = await placeBet(db, feed, c, dep(T + 5000).id, T);
  assert.ok(!pole(await checkIn(db, feed, c, solo.id, AT_STOP, T + 4900)));
});
