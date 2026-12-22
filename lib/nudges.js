// The coach: picks what is most worth doing right now. Pure, so the rules can be tested.
// Returns nudges, most pressing first: { id, icon, title, text, action?: { label, tab?|stop?|open? } }.
import * as Core from './core.js';
import { badgeList } from './badges.js';
import { local } from './calendar.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const NEAR = 250;

export function nudges({ now, player, bets, quests = [], stats, earned = [], favorites = [], pos, competitions = [], reminders = [], canRemind = false }) {
  const out = [], add = (id, icon, title, text, action) => out.push({ id, icon, title, text, action });
  const open = bets.filter(b => b.status === 'open').sort((a, b) => a.expected - b.expected);
  const streak = Core.dayStreak(player, now), { minute, weekday } = local(now);

  const next = open[0];
  if (next && now >= Core.windowOf(next).opens && now <= Core.windowOf(next).closes)
    add(`open-${next.id}`, '📍', `Check-in is open for line ${next.line}`, `Get to ${next.stop.name} before it leaves.`, { label: 'Go to ride', tab: 'rides' });
  else if (next && pos && next.city !== 'demo') {
    const walk = Core.walkTime(Core.distance(pos, next.stop));
    if (now >= Core.leaveAt(next.expected, walk) - 120 && now < next.expected)
      add(`leave-${next.id}`, '👟', 'Time to set off', `${next.stop.name} is about ${plural(Math.max(1, Math.round(walk / 60)), 'minute')} away on foot.`, { label: 'Go to ride', tab: 'rides' });
  }

  const due = reminders.find(r => r.enabled && r.days >> weekday & 1 && minute >= r.minute && minute < r.minute + 30);
  if (due && !open.length) add(`due-${due.id}`, '⏰', due.line ? `Time to call line ${due.line}` : 'Time to call your bus', `Your reminder for ${due.stop.name}.`, { label: 'See buses', stop: due.stop, city: due.city });

  if (!open.length) {
    const near = pos && favorites.map(f => ({ f, d: Core.distance(pos, f.stop) })).filter(x => x.d <= NEAR).sort((a, b) => a.d - b.d)[0];
    if (near) add(`near-${near.f.stop.id}`, '📌', near.d <= Core.RADIUS ? `You are at ${near.f.stop.name}` : `You are ${Math.round(near.d)} m from ${near.f.stop.name}`, 'Call the next bus. You are practically there already.', { label: 'See buses', stop: near.f.stop, city: near.f.city });
    if (streak.atRisk && streak.days >= 2) {
      const left = Math.max(1, Math.floor((1440 - minute) / 60));
      const saved = player.shields > 0 ? ` ${plural(player.shields, 'shield')} in reserve.` : '';
      add('streak', '🔥', `Keep your ${streak.days}-day streak`, `Catch one bus in the next ${plural(left, 'hour')}.${saved}`);
    }
  }

  for (const c of competitions) {
    const i = c.table?.findIndex(e => e.me), left = c.ends ? c.ends - now : null;
    if (i > 0 && c.state === 'on') {
      const gap = c.table[i - 1].score - c.table[i].score, unit = c.metric === 'catches' ? 'catch' : 'point';
      const units = gap === 1 ? unit : unit === 'catch' ? 'catches' : 'points';
      if (gap > 0) add(`rival-${c.code}`, '⚔️', `${c.table[i - 1].name} is ${gap} ${units} ahead`,
        left != null && left < 86400 ? `${c.name} ends in ${plural(Math.max(1, Math.round(left / 3600)), 'hour')}.` : `Close the gap in ${c.name}.`, { label: 'See standings', tab: 'compete' });
    }
  }

  const left = quests.filter(q => !q.done);
  if (quests.length && left.length === 1) add('last-quest', '✅', 'One quest to go', `${left[0].text} and collect the full-house bonus.`);

  if (stats) {
    const close = badgeList(stats, earned).filter(b => !b.got && b.target > 1 && b.stat !== 'longest' && b.value / b.target >= 0.6)
      .sort((a, b) => (a.target - a.value) - (b.target - b.value))[0];
    if (close) add(`badge-${close.id}`, close.icon, `Almost there: ${close.name}`, `${close.text}. ${close.value} of ${close.target} so far.`, { label: 'See badges', tab: 'me' });
  }

  if (player.wins >= 1 && !favorites.length) add('favorite', '⭐', 'Star the stop you use most', 'Its next buses will be waiting here every time you open the app.');
  else if (canRemind && favorites.length && !reminders.length) add('reminder', '⏰', 'Same bus every weekday?', 'Set a reminder and we will nudge you before it is time to call it.', { label: 'Set a reminder', open: 'reminder' });
  if (!player.wins && !open.length) add('start', '👋', 'Call your first bus', 'Pick a stop, choose a bus, and be there when it comes. The earlier you call it, the more it pays.');
  return out;
}
