// Days, weeks and clock times in Finland, whatever zone the server or the phone is in.
// Streaks, quests and weekly boards all turn over at midnight in Helsinki.
const ZONE = 'Europe/Helsinki';
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

// Unix seconds -> { day: 'YYYY-MM-DD', minute: minutes since midnight, weekday: 0 (Mon) .. 6 (Sun) }
export function local(t) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value]));
  const day = `${p.year}-${p.month}-${p.day}`;
  return { day, minute: +p.hour * 60 + +p.minute, second: +p.second, weekday: (new Date(day + 'T00:00Z').getUTCDay() + 6) % 7 };
}
export const dayOf = t => local(t).day;
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00Z') + n * 86400e3).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 86400e3);

// Unix seconds of local midnight at the start of a day.
export function startOfDay(day) {
  const utc = Date.parse(day + 'T00:00Z') / 1000;
  for (const offset of [2, 3]) {           // EET, EEST
    const t = utc - offset * 3600, l = local(t);
    if (l.day === day && l.minute === 0) return t;
  }
  return utc - 7200;
}
export function weekOf(t) {
  const { day, weekday } = local(t), monday = addDays(day, -weekday);
  return { day: monday, starts: startOfDay(monday), ends: startOfDay(addDays(monday, 7)) };
}
