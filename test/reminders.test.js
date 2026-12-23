import test from 'node:test';
import assert from 'node:assert';
import { checkIn, placeBet, GameError } from '../lib/bets.js';
import { addFavorite, addReminder, listReminders, removeReminder, setReminder, tick } from '../lib/reminders.js';
import { createCompetition, joinCompetition } from '../lib/competitions.js';
import { subscribe } from '../lib/push.js';
import { playerState, saveProfile } from '../lib/state.js';
import { local, startOfDay, addDays, dayOf } from '../lib/calendar.js';
import { testDb, fakeFeed, dep, AT_STOP, STOP, T } from './helpers.js';

const user = { id: 'u1', name: 'Ada' };
const outbox = () => { const sent = []; return { sent, send: async (_, to, m) => { sent.push({ to, ...m }); return 1; } }; };
const rejects = (p, status) => assert.rejects(p, e => e instanceof GameError && e.status === status);
const noon = startOfDay(dayOf(T)) + 12 * 3600;
const device = (db, u, now) => subscribe(db, u, { endpoint: 'https://fcm.googleapis.com/fcm/send/' + u.id, keys: { p256dh: 'x'.repeat(80), auth: 'y'.repeat(22) } }, now);

test('a ride reminder comes in time for the walk, once, with the live time', async () => {
  const db = await testDb(), feed = fakeFeed([dep(noon + 3600)]), { sent, send } = outbox();
  await placeBet(db, feed, user, dep(noon + 3600).id, noon, { walk: 1200 }); // 20 min on foot + 3 to spare
  await tick(db, feed, send, noon + 3600 - 1400);
  assert.equal(sent.length, 0);
  feed.list = [dep(noon + 3600, { expected: noon + 3600 + 240 })];
  await tick(db, feed, send, noon + 3600 - 1380);
  await tick(db, feed, send, noon + 3600 - 1380);
  assert.equal(sent.length, 1);
  assert.match(sent[0].body, /in 27 min, at 13\.04/);
});

test('no ride reminder when switched off, cancelled or already leaving', async () => {
  const db = await testDb(), feed = fakeFeed([dep(noon + 3600), dep(noon + 300)]), { sent, send } = outbox();
  await placeBet(db, feed, user, dep(noon + 300).id, noon); // due at once: the player is looking at the app
  await tick(db, feed, send, noon + 10);
  await placeBet(db, feed, user, dep(noon + 3600).id, noon);
  feed.list = [dep(noon + 3600, { cancelled: true })];
  await tick(db, feed, send, noon + 3100);
  const other = { id: 'u2' };
  feed.list = [dep(noon + 7200)];
  await placeBet(db, feed, other, dep(noon + 7200).id, noon);
  await saveProfile(db, other, { prefs: { rides: false, junk: 1 } });
  await tick(db, feed, send, noon + 7000);
  assert.deepEqual(sent, []);
});

test('weekly reminders: right day, right time, once a day, with the next buses', async () => {
  const db = await testDb(), feed = fakeFeed([dep(noon + 1200), dep(noon + 60)]), { sent, send } = outbox();
  const { weekday, minute } = local(noon);
  const r = await addReminder(db, user, { city: 'foli', stop: STOP, line: '7', days: 1 << weekday, minute });
  await addReminder(db, user, { city: 'foli', stop: STOP, days: 127 & ~(1 << weekday), minute });
  await tick(db, feed, send, noon - 60);
  assert.equal(sent.length, 0);
  await tick(db, feed, send, noon + 120);
  await tick(db, feed, send, noon + 180);
  assert.equal(sent.length, 1);
  assert.match(sent[0].title, /line 7 from Kauppatori/);
  assert.match(sent[0].body, /^Line 7 at 12\.20\. Call/); // the bus in a minute can no longer be called
  assert.equal(sent[0].url, '/?city=foli&stop=S1');
  await setReminder(db, user, r.id, false);
  await tick(db, feed, send, noon + 7 * 86400 + 60);
  assert.equal(sent.length, 1);
  await rejects(removeReminder(db, { id: 'u2' }, r.id), 404);
  await removeReminder(db, user, r.id);
  assert.equal((await listReminders(db, user)).length, 1);
});

test('the evening nudge saves a streak: once, not at night, not without a device', async () => {
  const db = await testDb(), feed = fakeFeed([]), { sent, send } = outbox();
  for (const n of [0, 1]) {
    feed.list = [dep(noon + n * 86400 + 1200)];
    const b = await placeBet(db, feed, user, feed.list[0].id, noon + n * 86400);
    await checkIn(db, feed, user, b.id, AT_STOP, noon + n * 86400 + 1100);
  }
  const at = (d, h) => startOfDay(addDays(dayOf(noon), d)) + h * 3600;
  await tick(db, feed, send, at(2, 18));
  assert.equal(sent.length, 0, 'no device');
  await device(db, user, noon);
  await tick(db, feed, send, at(2, 12)); await tick(db, feed, send, at(2, 22));
  assert.equal(sent.length, 0);
  await tick(db, feed, send, at(2, 18)); await tick(db, feed, send, at(2, 19));
  assert.equal(sent.length, 1);
  assert.match(sent[0].title, /2-day streak/);
  await tick(db, feed, send, at(6, 18)); await tick(db, feed, send, at(7, 18));
  assert.equal(sent.length, 2, 'one hello after five quiet days');
  await saveProfile(db, user, { prefs: { nudges: false } });
  await db.query('DELETE FROM nudges');
  await tick(db, feed, send, at(6, 18));
  assert.equal(sent.length, 2);
});

test('races: a warning before the end and the result after, to those who want them', async () => {
  const db = await testDb(), { sent, send } = outbox(), bo = { id: 'bo', name: 'Bo' };
  const { code } = await createCompetition(db, user, { mode: 'race', name: 'Derby', hours: 24 }, noon);
  await joinCompetition(db, bo, code, noon);
  await saveProfile(db, bo, { prefs: { rivals: false } });
  const end = noon + 86400;
  await tick(db, fakeFeed([]), send, end - 7200); await tick(db, fakeFeed([]), send, end - 7000);
  await tick(db, fakeFeed([]), send, end + 60); await tick(db, fakeFeed([]), send, end + 120);
  assert.deepEqual(sent.map(m => [m.to, m.title]), [['u1', 'Derby ends soon'], ['u1', 'Derby is over']]);
});

test('input is checked: stops, days, push services, names', async () => {
  const db = await testDb();
  await rejects(addFavorite(db, user, 'foli', { ...STOP, id: 'a|b' }, T), 400);
  await rejects(addFavorite(db, user, 'demo', STOP, T), 400);
  await rejects(addReminder(db, user, { city: 'foli', stop: STOP, days: 0, minute: 5 }), 400);
  await rejects(addReminder(db, user, { city: 'foli', stop: STOP, days: 1, minute: 1440 }), 400);
  const keys = { p256dh: 'x'.repeat(80), auth: 'y'.repeat(22) };
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://fcm.googleapis.com.evil.com/', 'https://fcm.googleapis.com:99/x', 'nope'])
    await rejects(subscribe(db, user, { endpoint, keys }, T), 400);
  await rejects(saveProfile(db, user, { nick: 'x' }), 400);
  await rejects(saveProfile(db, user, { avatar: '<b>' }), 400);
  assert.equal((await saveProfile(db, user, { nick: '  Bus\u200b   Queen ' })).name, 'Bus Queen');
  assert.equal((await saveProfile(db, user, { nick: '' })).name, 'Ada');
  for (let i = 0; i < 12; i++) await addFavorite(db, user, 'foli', { ...STOP, id: 'S' + i }, T + i);
  await addFavorite(db, user, 'foli', { ...STOP, id: 'S3' }, T);
  await rejects(addFavorite(db, user, 'foli', { ...STOP, id: 'S99' }, T), 409);
  const s = await playerState(db, fakeFeed([]), user, T);
  assert.equal(s.favorites.length, 12);
  assert.equal(s.quests.length, 3);
});
