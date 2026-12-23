// Badges: each is a number to reach, worked out from everything the player has caught.
import { dayOf, local } from './calendar.js';

const most = list => { const n = {}; for (const x of list) n[x] = (n[x] || 0) + 1; return Math.max(0, ...Object.values(n)); };

// Everything the badges look at. `caught`: every bet the player has won.
export function statsOf(player, caught, extra = {}) {
  const hour = b => local(b.scheduled).minute / 60;
  return {
    wins: player.wins, streak: player.best, days: player.bestDays || 0,
    sprints: caught.filter(b => b.sprint).length,
    longest: Math.max(0, ...caught.map(b => b.lead)),
    early: caught.filter(b => hour(b) >= 3 && hour(b) < 7).length,
    night: caught.filter(b => hour(b) >= 22 || hour(b) < 3).length,
    weekend: caught.filter(b => local(b.scheduled).weekday >= 5).length,
    stops: new Set(caught.map(b => b.stop.id)).size,
    lines: new Set(caught.map(b => `${b.city} ${b.line}`)).size,
    cities: new Set(caught.map(b => b.city)).size,
    inDay: most(caught.map(b => dayOf(b.settled))),
    regular: most(caught.map(b => b.stop.id)),
    doubles: caught.filter(b => b.double).length,
    questDays: extra.questDays || 0, raceWins: extra.raceWins || 0, crews: extra.crews || 0,
  };
}

const B = (id, icon, name, text, stat, target, group) => ({ id, icon, name, text, stat, target, group });
export const BADGES = [
  B('first', '🎟️', 'First Ride', 'Catch one bus', 'wins', 1, 'Catches'),
  B('wins10', '🚌', 'Regular', 'Catch 10 buses', 'wins', 10, 'Catches'),
  B('wins50', '🚍', 'Season Ticket', 'Catch 50 buses', 'wins', 50, 'Catches'),
  B('wins200', '🏛️', 'Public Institution', 'Catch 200 buses', 'wins', 200, 'Catches'),
  B('strike', '🎳', 'Strike!', 'Catch 3 buses in one day', 'inDay', 3, 'Catches'),
  B('roll', '🔥', 'On a Roll', '3 catches in a row', 'streak', 3, 'Streaks'),
  B('roll10', '☄️', 'Unmissable', '10 catches in a row', 'streak', 10, 'Streaks'),
  B('days3', '📅', 'Habit Forming', 'Catch a bus 3 days in a row', 'days', 3, 'Streaks'),
  B('days7', '🗓️', 'Perfect Week', '7 days in a row', 'days', 7, 'Streaks'),
  B('days30', '👑', 'Clockwork', '30 days in a row', 'days', 30, 'Streaks'),
  B('sprint', '🏃', 'Photo Finish', 'Check in with under 60 s left', 'sprints', 1, 'Style'),
  B('sprint10', '⚡', 'Adrenaline Commuter', '10 photo finishes', 'sprints', 10, 'Style'),
  B('ahead', '🔮', 'Fortune Teller', 'Win a bet placed 1 h+ ahead', 'longest', 3600, 'Style'),
  B('ahead12', '🧙', 'Prophet', 'Win a bet placed 12 h+ ahead', 'longest', 43200, 'Style'),
  B('double5', '🃏', 'High Roller', 'Win 5 daily doubles', 'doubles', 5, 'Style'),
  B('early', '🌅', 'Early Bird', 'Catch a bus before 7:00', 'early', 1, 'Explorer'),
  B('night', '🦉', 'Night Owl', 'Catch a bus after 22:00', 'night', 1, 'Explorer'),
  B('stops5', '🗺️', 'Explorer', 'Win at 5 different stops', 'stops', 5, 'Explorer'),
  B('stops25', '🧭', 'Cartographer', 'Win at 25 different stops', 'stops', 25, 'Explorer'),
  B('lines10', '🧵', 'Line Collector', 'Catch 10 different lines', 'lines', 10, 'Explorer'),
  B('cities', '🌉', 'Intercity', 'Catch buses in both cities', 'cities', 2, 'Explorer'),
  B('regular', '🪑', 'My Usual Bench', 'Win 10 times at the same stop', 'regular', 10, 'Explorer'),
  B('quests', '✅', 'Full Marks', 'Finish all 3 daily quests', 'questDays', 1, 'Rivals'),
  B('quests10', '🏅', 'Overachiever', 'Finish all 3 quests on 10 days', 'questDays', 10, 'Rivals'),
  B('crew', '🤝', 'Crewmate', 'Join a crew', 'crews', 1, 'Rivals'),
  B('race', '🏆', 'Race Winner', 'Win a duel or a race', 'raceWins', 1, 'Rivals'),
  B('race10', '🐐', 'Undisputed', 'Win 10 duels or races', 'raceWins', 10, 'Rivals'),
];

// Badges with progress. `earned`: ids already awarded (kept even if a rule changes later).
export const badgeList = (stats, earned = []) => BADGES.map(b => {
  const value = Math.min(b.target, stats[b.stat] || 0);
  return { ...b, value, got: earned.includes(b.id) || value >= b.target };
});
export const badgeById = id => BADGES.find(b => b.id === id);
