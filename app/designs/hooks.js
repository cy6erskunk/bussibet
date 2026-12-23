'use client';
// What the three design options share: the numbers behind each screen, without any looks.
// Everything here sits on the same store and rules as the current app.
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Core from '../../lib/core.js';
import { Providers } from '../../lib/providers.js';
import { api } from '../../lib/client-api.js';
import { GameProvider, depOf, isOpen, now, useGame, useNow } from '../game/store.js';
import { count, minutes, share } from '../game/ui.js';
import { JoinSheet, ManageSheet, NewSheet } from '../game/compete.js';
import { ProfileSheet, ReminderSheet } from '../game/me.js';

export function Design({ serverKey, children }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? <GameProvider serverKey={serverKey}>{children}</GameProvider> : null;
}

// The small panels all options reuse as they are, dressed by each option's own stylesheet.
const PANELS = { reminder: ReminderSheet, profile: ProfileSheet, new: NewSheet, join: JoinSheet, manage: ManageSheet };
export function Panels() {
  const { sheet } = useGame(), Panel = sheet && PANELS[sheet.kind];
  if (!Panel) return null;
  const { kind, ...props } = sheet;
  return <Panel key={kind + (props.code || '')} {...props} />;
}
export function Toast() {
  const { toast } = useGame(), [shown, setShown] = useState(null);
  useEffect(() => { if (!toast) return; setShown(toast); const i = setTimeout(() => setShown(null), 4200); return () => clearTimeout(i); }, [toast]);
  return <div role="status" aria-live="polite">{shown && <div key={shown.id} className="toast" popover="manual" ref={el => { try { el?.showPopover?.(); } catch {} }}>{shown.text.replace(/^\p{Extended_Pictographic}\s*/u, '')}</div>}</div>;
}

export const openRides = view => view.bets.filter(isOpen).sort((a, b) => a.expected - b.expected);
export const pastRides = view => view.bets.filter(b => !isOpen(b)).sort((a, b) => b.settled - a.settled).slice(0, 30);

// The next buses at a stop, with what each would pay right now.
export function useBoard(stop, { every = 30000 } = {}) {
  const { city, demo, server, view } = useGame(), t = useNow(5000);
  const [deps, setDeps] = useState(null), [error, setError] = useState(''), [crowd, setCrowd] = useState({});
  useEffect(() => {
    if (!stop) return;
    let gone = false;
    setDeps(null);
    const get = () => Providers[city].departures(stop).then(d => { if (!gone) { setDeps(d); setError(''); } }, e => { if (!gone) { setDeps(d => d || []); setError(e.message); } });
    get();
    if (server.state === 'in' && !demo) api(`/api/crowd?city=${city}&stop=${encodeURIComponent(stop.id)}`).then(r => { if (!gone) setCrowd(r.crowd); }, () => {});
    const i = setInterval(() => { if (!document.hidden) get(); }, every);
    return () => { gone = true; clearInterval(i); };
  }, [city, stop?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = (deps || []).filter(d => !d.cancelled && Math.max(d.expected, d.scheduled) > t).map(d => {
    const points = Core.basePoints(d.scheduled - t);
    return { ...d, left: d.expected - t, late: Math.round((d.expected - d.scheduled) / 60), pays: points && Core.payout(points, view.player.streak),
      mine: view.bets.some(b => depOf(b) === d.id && b.status !== 'void'), rivals: crowd[d.id] || 0 };
  }).sort((a, b) => a.left - b.left);
  return { rows, loading: !deps, error, lines: [...new Set(rows.map(r => r.line))].sort((a, b) => a.localeCompare(b, 'fi', { numeric: true })) };
}

// Starred stops in this city, nearest first; the practice stop in practice mode.
export function useStops() {
  const { view, city, demo, pos } = useGame();
  return useMemo(() => {
    if (demo) return [{ id: 'demo', code: 'DEMO', name: 'Practice Stop', lat: pos?.lat ?? 60.4518, lon: pos?.lon ?? 22.2666, d: null }];
    return view.favorites.filter(f => f.city === city).map(f => ({ ...f.stop, d: pos ? Core.distance(pos, f.stop) : null })).sort((a, b) => a.d - b.d);
  }, [view.favorites, city, demo, pos]);
}

// Asks for the location once if it was already allowed; never prompts on load.
export function useQuietLocation() {
  const { locate } = useGame();
  useEffect(() => { navigator.permissions?.query({ name: 'geolocation' }).then(r => { if (r.state === 'granted') locate().catch(() => {}); }).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useFinder() {
  const { city, demo, pos, locate, say } = useGame();
  const [found, setFound] = useState({ stops: [], fit: 1 }), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const show = (stops, fit = true) => { setFound(f => ({ stops, fit: fit ? f.fit + 1 : f.fit })); setNote(stops.length ? '' : 'No bus stops found.'); };
  const run = useCallback(async (text, fn) => { setBusy(true); setNote(text); try { await fn(); } catch (e) { setNote(e.message); } finally { setBusy(false); } }, []);
  useEffect(() => { setFound(f => ({ stops: [], fit: f.fit + 1 })); setNote(''); }, [city]);
  return {
    found, note, busy,
    near: () => run('Finding stops…', async () => show(await Providers[city].nearby(demo ? await locate().catch(() => null) : await locate()))),
    search: q => q.trim() && run('Searching…', async () => show(await Providers[city].search(q.trim()))),
    area: (box, zoom) => zoom < 14 ? say('Zoom in closer to load the stops here.') : run('Finding stops in this area…', async () => {
      const r = Core.stopsInArea(await Providers[city].area(box), box, 40);
      show(pos ? r.stops.map(s => ({ ...s, distance: Core.distance(pos, s) })) : r.stops, false);
    }),
  };
}

export function useCall(dep, stop, onDone) {
  const { view, pos, demo, server, placeBet, say } = useGame();
  const [double, setDouble] = useState(false), t = useNow(1000);
  const lead = dep.scheduled - t, base = Core.basePoints(lead), { streak } = view.player, usual = Core.payout(base, streak);
  const metres = pos && !demo ? Core.distance(pos, stop) : null, walk = metres == null ? null : Core.walkTime(metres), left = dep.expected - t;
  return {
    double, setDouble, doubleUsed: view.doubleUsed, t, lead, left, base, streak, usual, pays: double ? usual * 2 : usual, times: Core.streakMultiplier(streak),
    metres, walk, spare: walk == null ? null : left - walk, tight: walk != null && walk > left, ready: base > 0 && (demo || server.state === 'in'), signedOut: !demo && server.state === 'out',
    call: async () => { const bet = await placeBet(dep, stop, double); onDone(bet); }, fail: e => say(e.message),
  };
}

// The race to the stop. `speed` is how fast you need to go, in km/h; streets are taken as 1.3 times the straight line.
export const WALK = 6.1, JOG = 12.6;
export function useRide(b) {
  const { pos, demo, fake, setFake, checkIn, undoBet, say, view } = useGame();
  const t = useNow(1000), w = Core.windowOf(b), left = b.expected - t;
  const metres = demo ? (fake ? 0 : null) : pos ? Core.distance(pos, b.stop) : null, there = metres != null && metres <= Core.RADIUS;
  const speed = metres == null ? null : there ? 0 : left <= 0 ? 99 : metres * 1.3 / left * 3.6;
  const pace = there ? 'there' : speed == null ? 'unknown' : speed < 3.6 ? 'stroll' : speed < WALK ? 'walk' : speed < JOG ? 'jog' : 'run';
  const walk = metres == null ? null : there ? 0 : Core.walkTime(metres);
  return {
    t, left, metres, there, speed, pace, walk, spare: walk == null ? null : left - walk, late: Math.round((b.expected - b.scheduled) / 60),
    waiting: t < w.opens, opensIn: w.opens - t, sprint: left <= 60 && left >= 0, pays: Core.payout(b.points, view.player.streak, b.double),
    demo, fake, setFake, undoLeft: Math.max(0, 60 - (t - b.placed)), checkIn: () => checkIn(b), undo: () => undoBet(b), fail: e => say(e.message),
  };
}

// The pay-off, as rows that add up.
export function usePayoff({ bet, rewards, badges, before, player }) {
  const ticket = rewards.find(r => r.kind === 'ticket'), rest = rewards.filter(r => r.kind !== 'ticket');
  const lines = bet ? [
    [`Called ${minutes(bet.lead)} ahead`, bet.points],
    before.streak > 0 && [`${count(before.streak + 1, 'catch', 'catches')} in a row, × ${Core.streakMultiplier(before.streak).toFixed(1)}`, Core.payout(bet.points, before.streak) - bet.points],
    bet.double && ['Daily double, × 2', Core.payout(bet.points, before.streak)],
    bet.sprint && ['Photo finish', Core.SPRINT_BONUS],
    ...rest.map(r => [r.kind === 'quest' ? `Quest: ${r.text}` : r.text, r.points]),
  ].filter(Boolean) : [];
  const level = player && Core.level(player.points);
  return { lines, ticket, total: lines.reduce((n, l) => n + l[1], 0), level, up: before && level && level.number > Core.level(before.points).number, badges };
}

export function useRivals() {
  const { server, setServer, say } = useGame(), [feed, setFeed] = useState([]);
  const refresh = useCallback(() => api('/api/competitions').then(r => { setFeed(r.feed); setServer(s => ({ ...s, competitions: r.competitions })); }, () => {}), [setServer]);
  useEffect(() => { if (server.state !== 'in') return; refresh(); const i = setInterval(() => { if (!document.hidden) refresh(); }, 30000); return () => clearInterval(i); }, [server.state, refresh]);
  const quick = async () => {
    const r = await api('/api/competitions/quick', { method: 'POST' });
    say(r.matched ? 'Rival found! The duel is on.' : 'You are in the queue. The duel starts when a rival shows up.');
    await refresh();
  };
  return { list: server.competitions, feed, quick, fail: e => say(e.message) };
}
export const inviteTo = (c, say) => share({ title: 'BussiBet', url: `${location.origin}/?join=${c.code}`, text: `Join me on BussiBet: ${c.name}` }, say);
export const timeLeft = (c, t) => { const s = c.ends - t; return s >= 86400 ? `${count(Math.floor(s / 86400), 'day')} ${Math.floor(s % 86400 / 3600)} h left` : `${minutes(Math.max(0, s))} left`; };
export const unit = (c, n) => c.metric === 'catches' ? count(n, 'catch', 'catches') : count(n, 'point');
export const nameOf = e => e.me ? 'You' : e.name;

export function useLeaders() {
  const { city, demo, server } = useGame(), [scope, setScope] = useState('week'), [data, setData] = useState(null);
  const where = demo ? 'foli' : city, points = server.player.points;
  useEffect(() => {
    let gone = false;
    setData(null);
    api(`/api/leaderboard?scope=${scope}&city=${where}`).then(d => { if (!gone) setData(d); }, () => { if (!gone) setData({ top: [], failed: true }); });
    return () => { gone = true; };
  }, [scope, where, points]);
  const top = data?.top || [], me = data?.me, above = me && [...top].reverse().find(e => e.points > me.points);
  return { scope, setScope, top, me, above, loading: !data, failed: data?.failed, scopes: [['week', 'This week'], ['city', where === 'hsl' ? 'Helsinki' : 'Turku'], ['all', 'All time']], ends: data?.ends };
}
export const CITIES = [['hsl', 'Helsinki'], ['foli', 'Turku'], ['demo', 'Practice']];
export const nowS = now;
