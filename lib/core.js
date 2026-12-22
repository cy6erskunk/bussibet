// Game rules. Pure functions, shared by the browser, the server and the tests.
import { dayOf, daysBetween } from './calendar.js';

const MIN_LEAD = 3 * 60;        // bets close 3 min before the bus
const EARLY = 10 * 60;          // check-in opens 10 min before arrival
const GRACE = 60;               // ...and closes 1 min after departure
const RADIUS = 50;              // metres around the stop
const MAX_ACCURACY = 100;       // reject vaguer GPS fixes
const MAX_OPEN = 3;
const SPRINT_BONUS = 15;
const SHIELD_EVERY = 7;         // a streak shield for every 7 days in a row...
const MAX_SHIELDS = 2;          // ...and room for two

const basePoints = lead => lead < MIN_LEAD ? 0 : Math.round(10 + 30 * Math.log2(1 + lead / 600));
const streakMultiplier = streak => 1 + Math.min(streak, 10) * 0.1;

function distance(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
// Stops inside a map area {south,west,north,east}, closest to its centre first, at most `limit`.
// `more` says some were left out, so the player can zoom in.
function stopsInArea(stops, area, limit = 40) {
  const centre = { lat: (area.south + area.north) / 2, lon: (area.west + area.east) / 2 };
  const inside = stops.filter(s => s.lat >= area.south && s.lat <= area.north && s.lon >= area.west && s.lon <= area.east)
    .map(s => ({ s, d: distance(centre, s) })).sort((a, b) => a.d - b.d).map(x => x.s);
  return { stops: inside.slice(0, limit), more: inside.length > limit };
}
const windowOf = bet => ({ opens: bet.expected - EARLY, closes: Math.max(bet.expected, bet.expectedDep || 0) + GRACE });

function checkIn(bet, pos, now) {
  const w = windowOf(bet);
  if (now < w.opens) return { ok: false, reason: 'early', wait: w.opens - now };
  if (now > w.closes) return { ok: false, reason: 'late' };
  if (!(pos.accuracy <= MAX_ACCURACY)) return { ok: false, reason: 'accuracy', accuracy: Math.round(pos.accuracy) };
  const d = distance(pos, bet.stop);
  const allowed = RADIUS + Math.min(pos.accuracy, 40);
  if (d > allowed) return { ok: false, reason: 'far', distance: Math.round(d), allowed: Math.round(allowed) };
  return { ok: true, distance: Math.round(d) };
}

function validateBet(bets, dep, now) {
  if (dep.scheduled - now < MIN_LEAD) return 'Too late: bets close 3 minutes before the bus.';
  const open = bets.filter(b => b.status === 'open');
  if (open.length >= MAX_OPEN) return `You already have ${MAX_OPEN} open bets.`;
  if (bets.some(b => b.id === dep.id && b.status !== 'void')) return 'You already bet on this bus.';
  if (open.some(b => Math.abs(b.scheduled - dep.scheduled) < EARLY)) return 'You have a bet within 10 minutes of this one. One bus at a time!';
  return null;
}

// The daily double: one bet a day can be placed for double points, but a miss then costs its points.
const doubleUsed = (bets, now) => bets.some(b => b.double && b.status !== 'void' && dayOf(b.placed) === dayOf(now));

// What a bet pays if it is caught now, before the photo-finish bonus.
const payout = (points, streak, double) => Math.round(points * streakMultiplier(streak)) * (double ? 2 : 1);

// The daily streak: days in a row with at least one catch. A shield covers one missed day.
const missedDays = (player, day) => player.lastDay ? Math.max(0, daysBetween(player.lastDay, day) - 1) : 0;
function dayStreak(player, now) {
  const day = dayOf(now), missed = missedDays(player, day), days = player.dayStreak || 0;
  if (!days || missed > (player.shields || 0)) return { days: 0, today: false, atRisk: false };
  const today = player.lastDay === day;
  return { days, today, atRisk: !today };
}
function touchDay(player, now) {
  const day = dayOf(now);
  if (player.lastDay && daysBetween(player.lastDay, day) <= 0) return { used: 0, earned: 0 };
  const missed = missedDays(player, day), used = missed && missed <= (player.shields || 0) ? missed : 0;
  if (missed && !used) player.dayStreak = 0;
  player.shields = (player.shields || 0) - used;
  player.dayStreak = (player.dayStreak || 0) + 1;
  player.bestDays = Math.max(player.bestDays || 0, player.dayStreak);
  player.lastDay = day;
  const earned = player.dayStreak % SHIELD_EVERY === 0 && player.shields < MAX_SHIELDS ? 1 : 0;
  player.shields += earned;
  return { used, earned };
}

// Win/lose/void a bet and update the player's totals.
function settle(player, bet, outcome, now) {
  if (bet.status !== 'open') return 0;
  bet.status = outcome; bet.settled = now;
  if (outcome === 'won') {
    // Sprint bonus: you arrived with under 60 s to spare.
    const spare = bet.expected - now;
    bet.sprint = spare >= 0 && spare <= 60;
    bet.won = payout(bet.points, player.streak, bet.double) + (bet.sprint ? SPRINT_BONUS : 0);
    player.points += bet.won; player.streak++; player.wins++;
    player.best = Math.max(player.best, player.streak);
    bet.shield = touchDay(player, now);
    return bet.won;
  }
  if (outcome === 'lost') {
    player.streak = 0; player.losses++;
    if (bet.double) { const cost = Math.min(player.points, bet.points); player.points -= cost; bet.won = cost ? -cost : 0; }
  }
  return 0;
}

// Seconds to walk to a stop. Streets run about 1.3 times the straight line and people walk about
// 1.3 m/s, so it comes out at one second per metre as the crow flies.
const walkTime = metres => Math.round(metres);
// When to nudge a player to set off: in time to walk there with 3 minutes to spare, and at least 10 minutes ahead.
const leaveAt = (expected, walk = 0) => expected - Math.max(EARLY, walk + 180);

const LEVELS = [[0, 'Stop Lurker'], [100, 'Timetable Reader'], [300, 'Brisk Walker'], [700, 'Last-Second Sprinter'],
  [1500, 'Route Oracle'], [3000, 'Bus Whisperer'], [6000, 'Legend of the Depot'], [10000, 'Night Owl Navigator'],
  [16000, 'Minister of Transport'], [25000, 'The Timetable Itself']];
function level(points) {
  let i = 0; while (i + 1 < LEVELS.length && points >= LEVELS[i + 1][0]) i++;
  const next = LEVELS[i + 1];
  return { number: i + 1, title: LEVELS[i][1], next: next && next[0], progress: next ? (points - LEVELS[i][0]) / (next[0] - LEVELS[i][0]) : 1 };
}

const newPlayer = () => ({ points: 0, streak: 0, best: 0, wins: 0, losses: 0, dayStreak: 0, bestDays: 0, lastDay: null, shields: 0 });

export { MIN_LEAD, EARLY, GRACE, RADIUS, MAX_ACCURACY, MAX_OPEN, MAX_SHIELDS, SHIELD_EVERY, SPRINT_BONUS, basePoints, streakMultiplier, payout,
  doubleUsed, dayStreak, touchDay, distance, stopsInArea, windowOf, checkIn, validateBet, settle, walkTime, leaveAt, level, newPlayer };
