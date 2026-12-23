// Practice mode's score, kept in this browser. Same rules and rewards as the server, on invented buses.
import * as Core from './core.js';
import { dayOf } from './calendar.js';
import { questProgress } from './quests.js';
import { statsOf } from './badges.js';
import { rewardCatch } from './rewards.js';

export const freshPractice = () => ({ player: Core.newPlayer(), bets: [], rewards: {}, earned: [] });
// Fills in what saves from older versions of the game lack.
export const loadPractice = saved => ({ ...freshPractice(), ...saved, player: { ...Core.newPlayer(), ...saved?.player } });

const wonBets = g => g.bets.filter(b => b.status === 'won');
const extraOf = g => ({ questDays: Object.keys(g.rewards).filter(k => k.startsWith('quests:')).length });

export function practiceView(g, now, favorites = []) {
  const caught = wonBets(g), day = dayOf(now);
  return {
    player: g.player, bets: g.bets, earned: g.earned,
    quests: questProgress(day, caught, { favorites: new Set(favorites.map(f => f.stop.id)) }),
    stats: statsOf(g.player, caught, extraOf(g)), ticket: g.rewards[`ticket:${day}`] ?? null, doubleUsed: Core.doubleUsed(g.bets, now),
  };
}

// Settles a caught practice bet in place and returns its rewards, like the server's check-in does.
export function winPractice(g, bet, now) {
  Core.settle(g.player, bet, 'won', now);
  const { rewards, badges } = rewardCatch({ player: g.player, bet, caught: wonBets(g), have: new Set(Object.keys(g.rewards)),
    earned: g.earned, extra: extraOf(g), now });
  for (const r of rewards) g.rewards[r.key] = r.points;
  g.earned.push(...badges);
  return { rewards, badges };
}
