// Everything a catch can set off besides its own points: daily quests, the first-catch ticket,
// beating others to the same bus, and new badges. Shared by the server and practice mode.
import { dayOf } from './calendar.js';
import { ALL_QUESTS_BONUS, questProgress } from './quests.js';
import { badgeList, statsOf } from './badges.js';

export const POLE_BONUS = 10;

// The mystery ticket on the first catch of each day: [chance, points].
const TICKETS = [[0.45, 5], [0.30, 10], [0.18, 25], [0.06, 50], [0.01, 100]];
export function drawTicket(random = Math.random) {
  let r = random();
  for (const [chance, points] of TICKETS) if ((r -= chance) < 0) return points;
  return TICKETS[0][1];
}

// Works out the rewards due after a catch and adds their points to `player`.
// caught: all won bets, this one included. have: Set of reward keys already given.
// earned: badge ids already given. first: true if the player beat others to this bus.
// Returns { rewards: [{ key, kind, icon, text, points }], badges: [id] }; the caller stores them.
export function rewardCatch({ player, bet, caught, have, earned, extra = {}, favorites, first = false, now, random }) {
  const day = dayOf(now), rewards = [];
  const give = (key, kind, icon, text, points) => {
    if (have.has(key)) return;
    have.add(key); player.points += points;
    rewards.push({ key, kind, icon, text, points });
  };
  give(`ticket:${day}`, 'ticket', '🎫', 'Mystery ticket', drawTicket(random));
  if (first) give(`pole:${bet.id}`, 'pole', '🥇', 'First to the stop', POLE_BONUS);
  const quests = questProgress(day, caught, { favorites });
  for (const q of quests) if (q.done) give(`quest:${day}:${q.id}`, 'quest', q.icon, q.text, q.points);
  let questDays = extra.questDays || 0;
  if (quests.every(q => q.done) && !have.has(`quests:${day}`)) {
    give(`quests:${day}`, 'quests', '✅', 'All quests done', ALL_QUESTS_BONUS);
    questDays++;
  }
  const badges = newBadges(player, caught, { ...extra, questDays }, earned);
  return { rewards, badges };
}

export const newBadges = (player, caught, extra, earned) =>
  badgeList(statsOf(player, caught, extra)).filter(b => b.got && !earned.includes(b.id)).map(b => b.id);
