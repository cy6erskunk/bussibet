'use client';
// The game's state and everything a player can do. Screens read it with useGame().
// Real buses: the server keeps score for signed-in players. Practice mode: this browser.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as Core from '../../lib/core.js';
import { Providers } from '../../lib/providers.js';
import { api } from '../../lib/client-api.js';
import { sessionUser } from '../../lib/auth/session.js';
import { authClient } from '../../lib/auth/client.js';
import { loadPractice, practiceView, winPractice } from '../../lib/practice.js';
import { disablePush, notifyHidden, pushState } from '../../lib/notify.js';
import { play, setMuted } from '../../lib/fx.js';
import { dayOf } from '../../lib/calendar.js';

const Game = createContext(null);
export const useGame = () => useContext(Game);

export const now = () => Math.floor(Date.now() / 1000);
// Re-renders the calling component every `ms`; returns unix seconds.
export function useNow(ms = 1000) {
  const [t, set] = useState(now);
  useEffect(() => { const i = setInterval(() => set(now()), ms); return () => clearInterval(i); }, [ms]);
  return t;
}
// Server bets carry their own id and the departure's; practice bets use the departure id as id.
export const depOf = b => b.departureId ?? b.id;
export const isOpen = b => b.status === 'open';

const SAVE = 'bussibet';
function readSave(defaultCity) {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SAVE) || '{}'); } catch {}
  return { city: defaultCity, muted: false, favorites: [], dismissed: {}, ...s, demo: loadPractice(s.demo) };
}
const NO_SERVER = { state: 'loading', player: Core.newPlayer(), bets: [], quests: [], earned: [], favorites: [], reminders: [], competitions: [], profile: null };

export function GameProvider({ serverKey, children }) {
  const [save, setSave] = useState(() => readSave(serverKey ? 'hsl' : 'foli'));
  // server.state: loading | in (signed in) | out (signed out) | off (not set up) | error
  const [server, setServer] = useState(NO_SERVER);
  const [tab, setTab] = useState('play');
  const [toast, setToast] = useState(null);
  const [party, setParty] = useState(null);   // the celebration on screen
  const [sheet, setSheet] = useState(null);   // { kind, ...props }
  const [pos, setPos] = useState(null);
  const [push, setPush] = useState('off');
  const [fake, setFake] = useState(false);    // practice: pretend to be at the stop
  const live = useRef({}); live.current = { save, server, pos };

  const { city } = save, demo = city === 'demo';
  const update = useCallback(fn => setSave(s => ({ ...s, ...(typeof fn === 'function' ? fn(s) : fn) })), []);
  useEffect(() => { try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch {} setMuted(save.muted); }, [save]);

  const say = useCallback((text, tone) => setToast({ text, tone, id: Math.random() }), []);

  const load = useCallback(async () => {
    try {
      // Waits for the browser's session first: right after Google sign-in, the cookie only
      // exists once sessionUser has exchanged the one-time code in the URL.
      const user = await sessionUser();
      let d;
      try { d = await api('/api/state'); }
      catch (e) {
        // Signed in here but not on the server: refresh the session cookie and try once more.
        if (e.status !== 401 || !user || !(await sessionUser({ refresh: true }))) throw e;
        d = await api('/api/state');
      }
      // Keep the live predictions already on screen: the stored ones are only refreshed at check-in.
      setServer(s => ({ state: 'in', ...d, bets: d.bets.map(b => {
        const old = isOpen(b) && s.bets.find(x => x.id === b.id && x.live !== undefined);
        return old ? { ...b, expected: old.expected, expectedDep: old.expectedDep, live: old.live } : b;
      }) }));
      for (const n of d.notices) {
        const b = d.bets.find(x => x.id === n.bet);
        if (b) { if (n.outcome === 'lost') play('miss'); say(n.outcome === 'void' ? `Line ${b.line} was cancelled. No penalty.` : missText(b)); }
      }
      if (d.newBadges.length) setParty(p => p || { badges: d.newBadges, rewards: [] });
      return d;
    } catch (e) {
      setServer(s => {
        const keep = s.state === 'in' && ![401, 503].includes(e.status);
        return keep ? s : { ...NO_SERVER, state: { 401: 'out', 503: 'off' }[e.status] || 'error' };
      });
    }
  }, [say]);

  // Stars set while signed out move to the account on sign-in.
  const moved = useRef(false);
  useEffect(() => {
    if (server.state !== 'in' || moved.current || !live.current.save.favorites.length) return;
    moved.current = true;
    (async () => {
      let list;
      for (const f of live.current.save.favorites) try { ({ favorites: list } = await api('/api/favorites', { method: 'POST', body: f })); } catch {}
      update({ favorites: [] });
      if (list) setServer(s => ({ ...s, favorites: list }));
    })();
  }, [server.state, update]);

  useEffect(() => {
    load().then(d => { if (d) pushState({ relink: true }).then(setPush, () => {}); });
    const seen = () => { if (!document.hidden && live.current.server.state === 'in') load(); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [load]);

  // --- Where the player is ---
  const locate = useCallback(() => new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('This browser has no location support.'));
    navigator.geolocation.getCurrentPosition(p => { const at = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }; setPos(at); ok(at); },
      e => no(new Error(e.code === 1 ? 'Location is blocked. Allow it in your browser settings.' : 'Could not get your location. Try again outdoors.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
  }), []);
  // Live distance for the race to the stop, only while there is a real ride to track.
  const tracking = server.bets.some(isOpen) && (tab === 'rides' || !!pos);
  useEffect(() => {
    if (!tracking || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(p => setPos({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }), () => {}, { enableHighAccuracy: true });
    return () => navigator.geolocation.clearWatch(id);
  }, [tracking]);

  // --- Playing ---
  const view = useMemo(() => demo ? { ...NO_SERVER, state: 'in', ...practiceView(save.demo, now(), save.favorites), favorites: [] }
    : { ...server, favorites: server.state === 'in' ? server.favorites : save.favorites }, [demo, save.demo, save.favorites, server]);

  const setDemo = useCallback(fn => setSave(s => { const g = structuredClone(s.demo); fn(g); return { ...s, demo: g }; }), []);

  async function placeBet(dep, stop, double) {
    const bets = view.bets.map(b => ({ ...b, id: depOf(b) })), t = now();
    // Quick check here; the server checks again against the live feed.
    const err = Core.validateBet(bets, dep, t) || (double && view.doubleUsed ? 'You have already used today\'s daily double.' : null);
    if (err) throw new Error(err);
    let bet;
    if (demo) {
      const lead = dep.scheduled - t;
      bet = { ...dep, stop, city, lead, points: Core.basePoints(lead), placed: t, status: 'open', double };
      setDemo(g => g.bets.push(bet));
    } else {
      const walk = pos ? Core.walkTime(Core.distance(pos, stop)) : undefined;
      ({ bet } = await api('/api/bets', { method: 'POST', body: { departureId: dep.id, double, walk } }));
      setServer(s => ({ ...s, bets: [...s.bets, bet], doubleUsed: s.doubleUsed || double }));
    }
    play('bet');
    return bet;
  }
  async function undoBet(b) {
    if (demo) return setDemo(g => { g.bets = g.bets.filter(x => x.id !== b.id); });
    await api(`/api/bets/${b.id}`, { method: 'DELETE' });
    setServer(s => ({ ...s, bets: s.bets.filter(x => x.id !== b.id), doubleUsed: s.doubleUsed && !b.double }));
  }

  async function checkIn(b) {
    const before = view.player;
    let result, bet, player, rewards = [], badges = [];
    if (demo) {
      const at = fake ? { lat: b.stop.lat, lon: b.stop.lon, accuracy: 5 } : await locate();
      result = Core.checkIn(b, at, now());
      if (result.ok || result.reason === 'late') {
        const g = structuredClone(live.current.save.demo);
        bet = g.bets.find(x => x.id === b.id && isOpen(x));
        if (!bet) return;
        if (result.ok) ({ rewards, badges } = winPractice(g, bet, now()));
        else Core.settle(g.player, bet, 'lost', now());
        player = g.player; update({ demo: g });
      }
    } else {
      // The server judges the check-in with its own clock and the latest bus times.
      ({ result, bet, player, rewards, badges } = await api(`/api/bets/${b.id}/checkin`, { method: 'POST', body: await locate() }));
      setServer(s => ({ ...s, player, bets: s.bets.map(x => x.id === bet.id ? bet : x), earned: [...s.earned, ...badges] }));
      if (bet.status !== 'open') load();
    }
    if (result.ok) return setParty({ bet, rewards, badges, before, player });
    play('miss');
    say({ far: `You're ${result.distance} m from the stop. Get within ${result.allowed} m!`, early: 'Check-in is not open yet.', late: 'That bus has gone.',
      accuracy: `GPS is too vague (±${result.accuracy} m). Step into the open and retry.`, cancelled: `Line ${b.line} was cancelled. No penalty.` }[result.reason]);
  }

  // Every 20 s: fresh predictions for rides coming up, "time to go" notices, and settling what has left.
  const told = useRef(new Set());
  useEffect(() => {
    let busy = false;
    async function sweep() {
      if (busy) return; busy = true;
      try {
        const { save, server, pos } = live.current;
        const gone = save.demo.bets.filter(b => isOpen(b) && now() > Core.windowOf(b).closes);
        if (gone.length) {
          setDemo(g => { for (const b of g.bets) if (gone.some(x => x.id === b.id)) Core.settle(g.player, b, 'lost', now()); });
          play('miss'); say(missText(gone[0]));
        }
        const open = server.bets.filter(isOpen);
        // Latest prediction for a real bet, for the countdown only: the server decides outcomes.
        for (const b of open) if (b.expected - now() < 1800) try {
          const d = (await Providers[b.city].departures(b.stop, b.scheduled - 1800)).find(x => x.id === depOf(b));
          if (d && !d.cancelled) setServer(s => ({ ...s, bets: s.bets.map(x => x.id === b.id && isOpen(x) ? { ...x, expected: d.expected, expectedDep: d.expectedDep, live: d.live } : x) }));
        } catch {}
        for (const b of [...open, ...save.demo.bets.filter(isOpen)]) {
          const walk = pos && b.city !== 'demo' ? Core.walkTime(Core.distance(pos, b.stop)) : 0;
          if (told.current.has(b.id) || now() < Core.leaveAt(b.expected, walk) || now() > b.expected) continue;
          told.current.add(b.id);
          if (now() - b.placed < 90) continue; // just placed: they know
          const text = `Line ${b.line} reaches ${b.stop.name} in ${Math.max(1, Math.round((b.expected - now()) / 60))} min.`;
          play('nudge'); say(`👟 Time to set off! ${text}`); notifyHidden('Time to set off', text, `ride-${b.id}`);
        }
        if (open.some(b => now() > Core.windowOf(b).closes)) await load();
      } finally { busy = false; }
    }
    sweep();
    const i = setInterval(sweep, 20000);
    return () => clearInterval(i);
  }, [load, say, setDemo]);

  // --- Stops and links ---
  const starred = (c, stop) => view.favorites.some(f => f.city === c && f.stop.id === stop.id);
  async function toggleFavorite(c, stop) {
    const on = starred(c, stop), s = { id: stop.id, name: stop.name, code: stop.code || '', lat: stop.lat, lon: stop.lon };
    if (server.state === 'in') {
      const { favorites } = await api('/api/favorites', on ? { method: 'DELETE', body: { city: c, stopId: stop.id } } : { method: 'POST', body: { city: c, stop: s } });
      setServer(x => ({ ...x, favorites }));
    } else update(x => ({ favorites: on ? x.favorites.filter(f => !(f.city === c && f.stop.id === stop.id)) : [...x.favorites, { city: c, stop: s }] }));
    if (!on) { play('reward'); say(`⭐ ${stop.name} is starred. Its next buses now show under Play.`); }
  }
  const openStop = useCallback((c, stop) => { update({ city: c }); setSheet({ kind: 'stop', stop }); }, [update]);

  // Links into the game: /?join=CODE, /?tab=rides, /?city=foli&stop=1. Leaves other parameters alone.
  const follow = useCallback(async href => {
    const url = new URL(href, location.origin), q = url.searchParams;
    const [join, to, c, id] = ['join', 'tab', 'city', 'stop'].map(k => q.get(k));
    for (const k of ['join', 'tab', 'city', 'stop']) q.delete(k);
    if (url.href !== location.href) history.replaceState(null, '', url);
    if (['play', 'rides', 'compete', 'me'].includes(to)) setTab(to);
    if (join) { localStorage.setItem('join', join.slice(0, 12)); }
    const code = localStorage.getItem('join');
    // Remembered through sign-in, but a guest who closes it is not asked again on every visit.
    if (code && (join || live.current.server.state === 'in')) { setTab('compete'); setSheet({ kind: 'join', code }); }
    if (Providers[c] && id) try { const s = await Providers[c].stop(id); if (s) openStop(c, s); } catch {}
  }, [openStop]);
  useEffect(() => {
    if (server.state !== 'loading') follow(location.href);
  }, [server.state === 'loading', follow]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = e => { if (e.data?.open) { follow(e.data.open); load(); } };
    navigator.serviceWorker?.addEventListener('message', on);
    return () => navigator.serviceWorker?.removeEventListener('message', on);
  }, [follow, load]);

  // Browsers that can install the app say so with this event; keep it for the button in settings.
  const [installer, setInstaller] = useState(null);
  useEffect(() => {
    const offer = e => { e.preventDefault(); setInstaller(e); }, done = () => setInstaller(null);
    addEventListener('beforeinstallprompt', offer); addEventListener('appinstalled', done);
    return () => { removeEventListener('beforeinstallprompt', offer); removeEventListener('appinstalled', done); };
  }, []);

  const value = {
    installer, install: () => { installer?.prompt(); setInstaller(null); },
    view, server, save, update, city, demo, setCity: c => update({ city: c }),
    tab, setTab, toast, say, party, setParty, sheet, setSheet, pos, locate, push, setPush, fake, setFake,
    load, setServer, placeBet, undoBet, checkIn, starred, toggleFavorite, openStop,
    openBets: [...server.bets, ...save.demo.bets].filter(isOpen).length,
    dismiss: id => update(s => ({ dismissed: { day: dayOf(now()), ids: [...(s.dismissed.day === dayOf(now()) ? s.dismissed.ids : []), id] } })),
    signOut: async () => { try { await disablePush().catch(() => {}); await authClient.signOut(); } finally { location.assign('/'); } },
  };
  return <Game value={value}>{children}</Game>;
}

const missText = b => `Line ${b.line} left without you. ${b.double && b.won ? `The double cost ${-b.won} points. ` : ''}The next one won't.`;
