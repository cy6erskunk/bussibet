// Daily quests: the same three for everyone each day, so they can be talked about. Progress is
// worked out from the player's caught bets, so nothing has to be tracked separately.
import { dayOf, local } from './calendar.js';

// count(bet, before, ctx): does this catch count? `before` = catches settled earlier than it.
const any = () => true;
const POOL = {
  easy: [
    { id: 'catch', icon: '🚌', text: 'Catch a bus', target: 1, points: 10, count: any },
    { id: 'calm', icon: '😌', text: 'Check in 3 minutes early or more', target: 1, points: 10, count: b => b.expected - b.settled >= 180 },
    { id: 'rush', icon: '🚦', text: 'Catch a bus in rush hour (7–9 or 15–17)', target: 1, points: 15,
      count: b => { const h = local(b.scheduled).minute / 60; return h >= 7 && h < 9 || h >= 15 && h < 17; } },
    { id: 'favorite', icon: '⭐', text: 'Catch a bus at a favourite stop', target: 1, points: 10, count: (b, _, ctx) => ctx.favorites?.has(b.stop.id) },
  ],
  medium: [
    { id: 'twice', icon: '✌️', text: 'Catch 2 buses', target: 2, points: 25, count: any },
    { id: 'ahead30', icon: '🔮', text: 'Win a bet placed 30+ min ahead', target: 1, points: 20, count: b => b.lead >= 1800 },
    { id: 'newline', icon: '🆕', text: 'Catch a line you have never caught', target: 1, points: 20, count: (b, before) => !before.some(x => x.city === b.city && x.line === b.line) },
  ],
  hard: [
    { id: 'three', icon: '🎳', text: 'Catch 3 buses', target: 3, points: 40, count: any },
    { id: 'sprint', icon: '🏃', text: 'Photo finish: check in with under 60 s left', target: 1, points: 25, count: b => b.sprint },
    { id: 'newstop', icon: '🗺️', text: 'Catch a bus at a brand-new stop', target: 1, points: 30, count: (b, before) => !before.some(x => x.stop.id === b.stop.id) },
    { id: 'ahead60', icon: '🧙', text: 'Win a bet placed 1 h+ ahead', target: 1, points: 35, count: b => b.lead >= 3600 },
  ],
};
export const ALL_QUESTS_BONUS = 20;

const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const questsFor = day => Object.entries(POOL).map(([tier, list]) => list[hash(day + tier) % list.length]);

// `caught`: every bet the player has won. ctx.favorites: a Set of stop ids.
export function questProgress(day, caught, ctx = {}) {
  const today = caught.filter(b => dayOf(b.settled) === day).sort((a, b) => a.settled - b.settled);
  return questsFor(day).map(({ count, ...q }) => {
    const done = Math.min(q.target, today.filter(b => count(b, caught.filter(x => x.settled < b.settled), ctx)).length);
    return { ...q, progress: done, done: done >= q.target };
  });
}
