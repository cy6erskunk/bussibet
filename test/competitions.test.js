import test from 'node:test';
import assert from 'node:assert';
import { checkIn, placeBet, GameError } from '../lib/bets.js';
import { createCompetition, crewFeed, joinCompetition, leaveCompetition, listCompetitions, peek, quickDuel, resultsToAnnounce, finishDue } from '../lib/competitions.js';
import { playerState } from '../lib/state.js';
import { testDb, fakeFeed, dep, AT_STOP, T } from './helpers.js';

const [ann, bo, cy] = ['Ann', 'Bo', 'Cy'].map(name => ({ id: name.toLowerCase(), name }));
const rejects = (p, status, re) => assert.rejects(p, e => e instanceof GameError && e.status === status && (!re || re.test(e.message)));
async function win(db, p, at) {
  const feed = fakeFeed([dep(at + 1200)]);
  const bet = await placeBet(db, feed, p, dep(at + 1200).id, at);
  return (await checkIn(db, feed, p, bet.id, AT_STOP, at + 900, { random: () => 0 })).bet;
}

test('a duel starts when the second player joins, and only then counts', async () => {
  const db = await testDb();
  const { code } = await createCompetition(db, ann, { mode: 'duel', name: '  Tram\u0007 derby ', hours: 24 }, T);
  await win(db, ann, T); // before it starts
  assert.equal((await listCompetitions(db, ann, T + 1000))[0].state, 'waiting');
  assert.equal((await peek(db, bo, code, T)).name, 'Tram derby');
  await joinCompetition(db, bo, code.toLowerCase(), T + 2000);
  await rejects(joinCompetition(db, cy, code, T + 2001), 409, /two players/);
  const b = await win(db, bo, T + 3000);
  const [d] = await listCompetitions(db, ann, T + 5000);
  assert.deepEqual(d.table.map(e => [e.name, e.score, e.rank, e.me]), [['Bo', b.won, 1, false], ['Ann', 0, 2, true]]);
  assert.equal(d.table[0].id, undefined, 'user ids stay on the server');

  // Ann opening the app finishes the duel; Bo must still hear about it, once.
  const end = T + 2000 + 86400;
  assert.equal((await listCompetitions(db, ann, end))[0].state, 'over');
  assert.deepEqual((await resultsToAnnounce(db, end)).map(r => [r.user, r.won, r.rank, r.of]).sort(), [['ann', false, 2, 2], ['bo', true, 1, 2]]);
  await finishDue(db, end + 1);
  assert.deepEqual(await resultsToAnnounce(db, end + 1), []);
  await win(db, ann, T + 90000);
  assert.equal((await listCompetitions(db, ann, T + 95000))[0].table[1].score, 0, 'the final table is final');
  const s = await playerState(db, fakeFeed([]), bo, T + 95000);
  assert.ok(s.newBadges.includes('race'));
  assert.ok(!(await playerState(db, fakeFeed([]), bo, T + 95001)).newBadges.length, 'announced once');
});

test('a duel nobody scored in has no winner; leaving one forfeits it', async () => {
  const db = await testDb();
  const a = await createCompetition(db, ann, { mode: 'duel', hours: 24 }, T);
  await joinCompetition(db, bo, a.code, T);
  await finishDue(db, T + 86400);
  assert.ok((await resultsToAnnounce(db, T + 86400)).every(r => !r.won));
  const b = await createCompetition(db, ann, { mode: 'duel', hours: 24 }, T + 90000);
  await joinCompetition(db, bo, b.code, T + 90000);
  await rejects(leaveCompetition(db, cy, b.code, T + 90001), 404);
  await leaveCompetition(db, ann, b.code, T + 90002);
  assert.ok((await playerState(db, fakeFeed([]), bo, T + 90003)).earned.includes('race'));
});

test('quick duel pairs strangers, never a player with themselves', async () => {
  const db = await testDb();
  const a = await quickDuel(db, ann, T);
  assert.equal(a.matched, false);
  assert.deepEqual(await quickDuel(db, ann, T + 5), { code: a.code, matched: false });
  const b = await quickDuel(db, bo, T + 10);
  assert.deepEqual(b, { code: a.code, matched: true, rival: 'ann' });
  assert.equal((await quickDuel(db, cy, T + 20)).matched, false);
  // Two players somehow both waiting: the next tap brings them together and leaves no stray duel behind.
  await db.query(`INSERT INTO competitions (code, mode, name, metric, hours, open, created_by, created) VALUES ('WAIT22', 'duel', 'Quick duel', 'points', 72, true, 'ann', $1)`, [T]);
  await db.query("INSERT INTO competition_members (competition_id, user_id, joined) SELECT id, 'ann', $1 FROM competitions WHERE code = 'WAIT22'", [T]);
  assert.equal((await quickDuel(db, cy, T + 30)).code, 'WAIT22');
  assert.equal((await listCompetitions(db, cy, T + 40)).length, 1);
});

test('a crew is scored week by week, crowns a champion, and shares catches without the stop', async () => {
  const db = await testDb();
  const { code } = await createCompetition(db, ann, { mode: 'crew', name: 'Line 7', metric: 'catches' }, T);
  await joinCompetition(db, bo, code, T);
  await joinCompetition(db, bo, code, T); // twice is fine
  await win(db, bo, T);
  let [c] = await listCompetitions(db, ann, T + 2000);
  assert.deepEqual(c.table.map(e => [e.name, e.score]), [['Bo', 1], ['Ann', 0]]);
  const feed = await crewFeed(db, ann, T + 2000);
  assert.equal(feed[0].line, '7');
  assert.ok(!JSON.stringify(feed).includes('Kauppatori'));
  assert.equal((await crewFeed(db, cy, T + 2000)).length, 0);
  [c] = await listCompetitions(db, ann, T + 7 * 86400);
  assert.deepEqual(c.table.map(e => e.score), [0, 0]);
  assert.equal(c.champion.name, 'Bo');
  await leaveCompetition(db, ann, code, T); await leaveCompetition(db, bo, code, T);
  await rejects(peek(db, ann, code, T), 404);
});

test('limits: bad input, full lists, over', async () => {
  const db = await testDb();
  await rejects(createCompetition(db, ann, { mode: 'war' }, T), 400);
  await rejects(createCompetition(db, ann, { mode: 'race', hours: 5 }, T), 400);
  for (let i = 0; i < 5; i++) await createCompetition(db, ann, { mode: 'race', hours: 24 }, T);
  await rejects(createCompetition(db, ann, { mode: 'race', hours: 24 }, T), 409, /already in 5/);
  const { code } = await createCompetition(db, bo, { mode: 'race', hours: 24 }, T);
  await rejects(joinCompetition(db, cy, code, T + 86400), 409, /over/);
  await rejects(joinCompetition(db, cy, 'NOPE22', T), 404);
});
