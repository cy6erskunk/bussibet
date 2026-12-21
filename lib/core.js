// Game rules. Pure functions, shared by the browser, the server and the tests.
const MIN_LEAD = 3 * 60;        // bets close 3 min before the bus
const EARLY = 10 * 60;          // check-in opens 10 min before arrival
const GRACE = 60;               // ...and closes 1 min after departure
const RADIUS = 50;              // metres around the stop
const MAX_ACCURACY = 100;       // reject vaguer GPS fixes
const MAX_OPEN = 3;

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

// Win/lose/void a bet and update the player's totals.
function settle(player, bet, outcome, now) {
  if (bet.status !== 'open') return 0;
  bet.status = outcome; bet.settled = now;
  if (outcome === 'won') {
    // Sprint bonus: you arrived with under 60 s to spare.
    const spare = bet.expected - now;
    bet.sprint = spare >= 0 && spare <= 60;
    bet.won = Math.round(bet.points * streakMultiplier(player.streak)) + (bet.sprint ? 15 : 0);
    player.points += bet.won; player.streak++; player.wins++;
    player.best = Math.max(player.best, player.streak);
    return bet.won;
  }
  if (outcome === 'lost') { player.streak = 0; player.losses++; }
  return 0;
}

const LEVELS = [[0, 'Stop Lurker'], [100, 'Timetable Reader'], [300, 'Brisk Walker'], [700, 'Last-Second Sprinter'],
  [1500, 'Route Oracle'], [3000, 'Bus Whisperer'], [6000, 'Legend of the Depot']];
function level(points) {
  let i = 0; while (i + 1 < LEVELS.length && points >= LEVELS[i + 1][0]) i++;
  const next = LEVELS[i + 1];
  return { number: i + 1, title: LEVELS[i][1], next: next && next[0], progress: next ? (points - LEVELS[i][0]) / (next[0] - LEVELS[i][0]) : 1 };
}

function badges(player, bets) {
  const won = bets.filter(b => b.status === 'won');
  return [
    ['🎟️', 'First Ride', 'Catch one bus', won.length >= 1],
    ['🔥', 'On a Roll', '3 in a row', player.best >= 3],
    ['🏃', 'Photo Finish', 'Arrive with under 60 s left', won.some(b => b.sprint)],
    ['🔮', 'Fortune Teller', 'Win a bet placed 1 h+ ahead', won.some(b => b.lead >= 3600)],
    ['🌅', 'Early Bird', 'Catch a bus before 7:00', won.some(b => new Date(b.scheduled * 1000).getHours() < 7)],
    ['🗺️', 'Explorer', 'Win at 5 different stops', new Set(won.map(b => b.stop.id)).size >= 5],
  ];
}

export { MIN_LEAD, EARLY, GRACE, RADIUS, MAX_ACCURACY, basePoints, streakMultiplier, distance, stopsInArea, windowOf, checkIn, validateBet, settle, level, badges };
