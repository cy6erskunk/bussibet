import test from 'node:test';
import assert from 'node:assert';
import * as Core from '../lib/core.js';
import { loadPractice, practiceView, winPractice } from '../lib/practice.js';
import { T, STOP } from './helpers.js';

const bet = extra => ({ id: 'demo|1', city: 'demo', line: '7', stop: STOP, status: 'open', scheduled: T, expected: T, placed: T - 900, lead: 900, points: 50, ...extra });

test('a save from the first version of the game still loads and plays', () => {
  const g = loadPractice({ player: { points: 90, streak: 2, best: 2, wins: 2, losses: 1 }, bets: [] });
  g.bets.push(bet());
  const { rewards, badges } = winPractice(g, g.bets[0], T - 200);
  assert.ok(badges.includes('roll'));
  assert.equal(g.player.points, 90 + g.bets[0].won + rewards.reduce((n, r) => n + r.points, 0));
  const v = practiceView(g, T);
  assert.equal(Core.dayStreak(v.player, T).days, 1);
  assert.ok(v.ticket >= 5);
  assert.ok(v.quests.length === 3 && v.earned.includes('first'));
  assert.deepEqual(JSON.parse(JSON.stringify(g)), JSON.parse(JSON.stringify(loadPractice(JSON.parse(JSON.stringify(g))))), 'survives storage');
});
