'use client';
// Home: what to do now, today's quests, your stops with their next buses, and finding a stop.
import { Fragment, useCallback, useEffect, useState } from 'react';
import * as Core from '../../lib/core.js';
import { Providers } from '../../lib/providers.js';
import { nudges } from '../../lib/nudges.js';
import { ALL_QUESTS_BONUS } from '../../lib/quests.js';
import { addDays, dayOf, startOfDay } from '../../lib/calendar.js';
import { canPush } from '../../lib/notify.js';
import StopMap, { AREA_ZOOM } from './stop-map.js';
import { isOpen, now, useGame, useNow } from './store.js';
import { Bar, Countdown, Icon, Line, Star, metres, minutes } from './ui.js';

export default function Play({ serverKey }) {
  const { view, setTab, city, demo } = useGame();
  const hasStops = !demo && view.favorites.some(f => f.city === city);
  const next = view.bets.filter(isOpen).sort((a, b) => a.expected - b.expected)[0];
  return (
    <>
      {next && <button className="next-ride led" onClick={() => setTab('rides')}>
        <span className="led-text">{next.line}</span><span className="grow">{next.stop.name}<small>Your next ride</small></span>
        <span className="led-text"><Countdown to={next.expected} /></span><Icon name="chevron" size={18} /></button>}
      <Coach />
      {/* Calling a bus comes first: from your own stops if you have any here, else by finding one. */}
      {(hasStops ? [['stops', <Favorites />], ['quests', <Quests />], ['find', <Finder serverKey={serverKey} />]]
        : [['find', <Finder serverKey={serverKey} />], ['quests', <Quests />]]).map(([key, el]) => <Fragment key={key}>{el}</Fragment>)}
    </>
  );
}

function Coach() {
  const { view, pos, save, demo, dismiss, setTab, openStop, setSheet, server } = useGame();
  const t = useNow(15000);
  if (view.state === 'loading') return null;
  const hidden = save.dismissed.day === dayOf(t) ? save.dismissed.ids : [];
  const n = nudges({ now: t, ...view, pos: demo ? null : pos, canRemind: server.state === 'in' && canPush() })
    .find(x => !hidden.includes(x.id));
  if (!n) return null;
  const go = ({ tab, stop, city, open }) => tab ? setTab(tab) : stop ? openStop(city, stop) : setSheet({ kind: open });
  return (
    <div className="coach" key={n.id} role="status">
      <span className="coach-icon" aria-hidden="true">{n.icon}</span>
      <div className="grow"><b>{n.title}</b><p>{n.text}</p>{n.action && <button className="text" onClick={() => go(n.action)}>{n.action.label}</button>}</div>
      <button className="round small" onClick={() => dismiss(n.id)} aria-label="Hide this tip today"><Icon name="close" size={16} /></button>
    </div>
  );
}

function Quests() {
  const { view } = useGame();
  const t = useNow(60000), done = view.quests.filter(q => q.done).length;
  if (!view.quests.length) return null;
  return (
    <section className="card quests">
      <div className="top"><h2>Today&apos;s quests</h2><small>new in {minutes(startOfDay(addDays(dayOf(t), 1)) - t)}</small></div>
      {view.quests.map(q => (
        <div key={q.id} className={`quest ${q.done ? 'done' : ''}`}>
          <span className="quest-icon" aria-hidden="true">{q.done ? '✓' : q.icon}</span>
          <span className="grow">{q.text}{q.target > 1 && !q.done && <Bar value={q.progress / q.target} tone="green" />}</span>
          <b>{q.done ? 'Done' : `+${q.points}`}</b>
        </div>))}
      <div className={`quest house ${done === 3 ? 'done' : ''}`}><span className="pips" aria-hidden="true">{[0, 1, 2].map(i => <i key={i} className={i < done ? 'on' : ''} />)}</span>
        <span className="grow">{done === 3 ? 'Full house! Back tomorrow for three more.' : 'Finish all three'}</span><b>+{ALL_QUESTS_BONUS}</b></div>
      <div className="quest house"><span className="quest-icon" aria-hidden="true">🎫</span><span className="grow">{view.ticket ? `Today's mystery ticket paid ${view.ticket}` : 'First catch of the day wins a mystery ticket'}</span><b>{view.ticket ? 'Done' : 'up to 100'}</b></div>
    </section>
  );
}

function Favorites() {
  const { view, city, demo, pos, openStop } = useGame();
  if (demo) return null;
  const list = view.favorites.filter(f => f.city === city).map(f => ({ ...f, d: pos ? Core.distance(pos, f.stop) : null }));
  if (pos) list.sort((a, b) => a.d - b.d);
  if (!list.length) return null;
  return (
    <section>
      <h2>Your stops</h2>
      {list.map((f, i) => <Favorite key={f.stop.id} stop={f.stop} city={f.city} d={f.d} live={i < 4} onOpen={() => openStop(f.city, f.stop)} />)}
    </section>
  );
}
function Favorite({ stop, city, d, live, onOpen }) {
  const { view } = useGame();
  const t = useNow(10000), [deps, setDeps] = useState(null);
  useEffect(() => {
    if (!live) return;
    let gone = false;
    const get = () => document.hidden || Providers[city].departures(stop).then(x => { if (!gone) setDeps(x); }, () => { if (!gone) setDeps(x => x || []); });
    get();
    const i = setInterval(get, 60000);
    return () => { gone = true; clearInterval(i); };
  }, [city, stop.id, live]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = (deps || []).filter(x => !x.cancelled && x.scheduled - t >= Core.MIN_LEAD).slice(0, 3);
  return (
    <button className="card fav" onClick={onOpen}>
      <span className="top"><Star on size={20} /><b className="grow">{stop.name}</b><small>{stop.code}{d != null && `, ${metres(d)}`}</small></span>
      {live && <span className="next-buses">{next.length ? next.map(x => <span key={x.id} className="mini"><Line>{x.line}</Line>{minutes(x.expected - t)}<b>+{Core.payout(Core.basePoints(x.scheduled - t), view.player.streak)}</b></span>)
        : <small>{deps ? 'No buses to call right now' : 'Loading buses…'}</small>}</span>}
    </button>
  );
}

const AREA_LIMIT = 40;
function Finder({ serverKey }) {
  const { city, setCity, demo, pos, locate, openStop, starred, say } = useGame();
  const [found, setFound] = useState({ stops: [], fit: 1 }), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [query, setQuery] = useState('');
  const show = (stops, fit = true) => { setFound(f => ({ stops, fit: fit ? f.fit + 1 : f.fit })); setNote(stops.length ? '' : 'No bus stops found.'); };

  const run = useCallback(async (text, fn) => {
    setBusy(true); setNote(text);
    try { await fn(); } catch (e) { setNote(e.message); } finally { setBusy(false); }
  }, []);
  const near = useCallback(() => run('Finding stops…', async () => {
    const at = demo ? await locate().catch(() => null) : await locate();
    show(await Providers[city].nearby(at));
  }), [city, demo, locate, run]);

  useEffect(() => {
    let gone = false;
    setFound(f => ({ stops: [], fit: f.fit + 1 })); setNote('');
    if (demo) Providers.demo.nearby(pos).then(s => { if (!gone) show(s); });
    // Show nearby stops straight away if location was already allowed (never prompts on load).
    else navigator.permissions?.query({ name: 'geolocation' }).then(r => { if (!gone && r.state === 'granted') near(); }).catch(() => {});
    return () => { gone = true; };
  }, [city]); // eslint-disable-line react-hooks/exhaustive-deps

  const area = (box, zoom) => {
    if (zoom < AREA_ZOOM) return say('Zoom in closer to load the stops here.');
    run('Finding stops in this area…', async () => {
      const r = Core.stopsInArea(await Providers[city].area(box), box, AREA_LIMIT);
      show(pos ? r.stops.map(s => ({ ...s, distance: Core.distance(pos, s) })) : r.stops, false);
      setNote(!r.stops.length ? 'No bus stops in this area. Move the map and try again.' : r.more ? `Showing the ${AREA_LIMIT} stops closest to the middle of the map. Zoom in to see the rest.` : '');
    });
  };
  const credit = Providers[city].credit;
  return (
    <section>
      <div className="top"><h2>Find a stop</h2>
        <select className="city" value={city} onChange={e => setCity(e.target.value)} aria-label="City">
          <option value="hsl">Helsinki</option><option value="foli">Turku</option><option value="demo">Practice</option></select></div>
      {!demo && <form className="search" onSubmit={e => { e.preventDefault(); if (query.trim()) run('Searching…', async () => show(await Providers[city].search(query.trim()))); }}>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Stop name or number" aria-label="Stop name or number" enterKeyHint="search" />
        <button className="round" aria-label="Search" disabled={busy}><Icon name="search" /></button>
        <button type="button" className="primary near" onClick={near} disabled={busy}><Icon name="pin" size={18} />Near me</button>
      </form>}
      {city === 'hsl' && !serverKey && <HslKey />}
      {demo && <p className="muted">Practice buses are invented and kept in a separate score. Call one, then pretend you are at the stop.</p>}
      {!demo && <StopMap key={city} city={city} stops={found.stops} me={pos} fit={found.fit} starred={s => starred(city, s)} busy={busy} onStop={s => openStop(city, s)} onArea={area} />}
      {note && <p className="muted" role="status">{note}</p>}
      <div className="stops">{found.stops.map(s => (
        <button key={s.id} className="stop" onClick={() => openStop(city, s)}><span className="flag" aria-hidden="true" /><span className="grow">{s.name}<small>{s.code}{s.distance != null && !demo && `, ${metres(s.distance)}`}</small></span><Icon name="chevron" size={18} /></button>))}</div>
      <p className="muted credit">{typeof credit === 'function' ? credit() : credit}</p>
    </section>
  );
}
function HslKey() {
  const { say } = useGame();
  const [key, setKey] = useState('');
  return (
    <details className="card"><summary>HSL key setup</summary>
      <p className="muted">HSL needs a free key from <a href="https://portal-api.digitransit.fi" target="_blank" rel="noopener">portal-api.digitransit.fi</a>. Paste it here; it stays on this device and is sent only to this app&apos;s server, which passes it to Digitransit.</p>
      <form className="search" onSubmit={e => { e.preventDefault(); localStorage.setItem('hslKey', key.trim()); setKey(''); e.target.closest('details').open = false; say('Key saved on this device.'); }}>
        <input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="Digitransit key" aria-label="Digitransit key" autoComplete="off" /><button>Save</button></form>
    </details>
  );
}
