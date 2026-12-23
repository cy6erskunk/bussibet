'use client';
// Option 2, Dash: the phone as a car's dashboard. The home screen is the radio: your stops are the
// preset buttons and the tuning band is time. A ride is the instrument cluster, where the big dial
// shows the speed you need to keep to make it.
import { useEffect, useRef, useState } from 'react';
import * as Core from '../../../lib/core.js';
import { badgeList } from '../../../lib/badges.js';
import { api } from '../../../lib/client-api.js';
import { addDays, dayOf, weekOf } from '../../../lib/calendar.js';
import { useGame, useNow } from '../../game/store.js';
import StopMap from '../../game/stop-map.js';
import { Icon, clock, count, dayPrefix, metres, minutes, share, span } from '../../game/ui.js';
import { CITIES, Design, JOG, Panels, Toast, inviteTo, nameOf, openRides, pastRides, timeLeft, unit, useBoard, useCall, useFinder, useLeaders, usePayoff, useQuietLocation, useRide, useRivals, useStops } from '../hooks.js';
import { Dial, Lamp, Lever, Odometer, Push } from './parts.js';

export default ({ serverKey }) => <Design serverKey={serverKey}><Shell /></Design>;
const TABS = [['play', 'Radio'], ['rides', 'Drive'], ['compete', 'Rivals'], ['me', 'Me']];

function Shell() {
  const { tab, setTab, sheet, party } = useGame(), i = TABS.findIndex(x => x[0] === tab);
  useQuietLocation();
  useEffect(() => { scrollTo(0, 0); }, [tab]);
  return (
    <>
      <Lamps />
      <main key={tab}>{tab === 'play' ? <Radio /> : tab === 'rides' ? <Drive /> : tab === 'compete' ? <Rivals /> : <Me />}</main>
      <nav aria-label="Main"><span className="slot" aria-hidden="true"><i style={{ left: `${i * 25 + 12.5}%` }} /></span>{TABS.map(([id, text]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{text}</button>)}</nav>
      {sheet?.kind === 'stop' && !party && <Stop key={sheet.stop.id} {...sheet} />}
      {sheet?.kind === 'find' && !party && <Find />}
      {sheet?.kind === 'call' && !party && <Call key={sheet.dep.id} {...sheet} />}
      {party ? <Result party={party} /> : <Panels />}
      <Toast />
    </>
  );
}

// Warning lamps and the points on the clock, always in view.
function Lamps() {
  const { view, server } = useGame(), t = useNow(15000), s = Core.dayStreak(view.player, t), next = openRides(view)[0];
  const open = next && t >= Core.windowOf(next).opens;
  return (
    <header>
      <div className="lamps">
        <Lamp icon="streak" tone={s.today ? 'green' : s.atRisk ? 'amber' : ''} label={`${s.days}-day streak${s.atRisk ? ', needs a catch today' : ''}`} />
        <Lamp icon="rides" tone={open ? 'green' : next ? 'amber' : ''} label={open ? 'Check-in is open' : next ? 'A bus is called' : 'No bus called'} />
        <Lamp text="2×" tone={view.doubleUsed ? '' : 'green'} label={view.doubleUsed ? 'Daily double used' : 'Daily double ready'} />
        <Lamp icon="shield" tone={view.player.shields ? 'blue' : ''} label={count(view.player.shields, 'shield')} />
        <Lamp icon="bell" tone={server.reminders.some(r => r.enabled) ? 'blue' : ''} label="Reminders" />
      </div>
      <Odometer value={view.player.points} />
    </header>
  );
}

function Panel({ title, onClose, children, ...rest }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); d.focus(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} tabIndex={-1} aria-label={title} className="unit-panel" {...rest} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
      <div className="head"><h2>{title}</h2><button className="key" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button></div>
      {children}
    </dialog>
  );
}

// --- The radio ---
const PX = 26; // per minute on the band
function Radio() {
  const { demo, server, setSheet, view } = useGame(), stops = useStops(), [pick, setPick] = useState(null);
  const stop = stops.find(s => s.id === pick) || stops[0], { rows, loading, error } = useBoard(stop), buses = rows.filter(r => r.pays);
  const [id, setId] = useState(null), i = Math.max(0, buses.findIndex(b => b.id === id)), bus = buses[i], tape = useRef(null);
  const tune = n => tape.current?.children[0].querySelectorAll('.station')[n]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  return (
    <>
      <section className="alu radio">
        <div className="glass">
          <div className="station-name"><h1>{stop?.name || 'No stops set'}</h1><span>{stop?.d != null ? <>{metres(stop.d)}<br />{minutes(Math.max(60, Core.walkTime(stop.d)))} walk</> : null}</span></div>
          <Band key={stop?.id} buses={buses} on={bus?.id} tape={tape} onTune={setId} />
          <div className="readout">{bus ? <><b className="big">{bus.line}</b><span className="to"><span lang="fi">{bus.headsign}</span><small>{clock(bus.scheduled)}{bus.late ? `, ${Math.abs(bus.late)} min ${bus.late > 0 ? 'late' : 'early'}` : ''}{bus.rivals ? `, ${count(bus.rivals, 'rival')}` : ''}</small></span><b className="in">{minutes(bus.left)}</b></>
            : <p>{!stop ? 'Find a stop and star it to store it on a button.' : error || (loading ? 'Tuning…' : 'No buses to call right now')}</p>}</div>
        </div>
        <div className="presets">{stops.slice(0, 3).map((s, n) => <button key={s.id} aria-pressed={s.id === stop?.id} onClick={() => { setPick(s.id); setId(null); }}><small>{n + 1}</small>{s.name.replace(/\s*\(.*/, '')}</button>)}
          <button className="find" onClick={() => setSheet({ kind: 'find' })}><small><Icon name="search" size={14} /></small>Find</button></div>
        <div className="controls">
          <button className="knob" onClick={() => tune(i - 1)} disabled={i < 1} aria-label="Earlier bus"><Icon name="chevron" size={24} /></button>
          <Push data-call lit={!!bus && !bus.mine} disabled={!bus || bus.mine} note={bus && !bus.mine ? `+${bus.pays}` : null} onClick={() => setSheet({ kind: 'call', dep: bus, stop })}>{bus?.mine ? 'Called' : 'Call'}</Push>
          <button className="knob" onClick={() => tune(i + 1)} disabled={i >= buses.length - 1} aria-label="Later bus"><Icon name="chevron" size={24} /></button>
        </div>
      </section>
      {server.state === 'out' && !demo && <p className="plate"><a href="/auth/sign-in">Sign in</a> to call real buses, or pick Practice under Find.</p>}
      {stop && <button className="key wide" data-all onClick={() => setSheet({ kind: 'stop', stop })}>All departures</button>}
      <section className="glass trip"><h2>Trip computer</h2>{view.quests.map(q => <div key={q.id} className={q.done ? 'done' : ''}><span>{q.text}</span><span className="cells" aria-hidden="true">{Array.from({ length: q.target }, (_, n) => <i key={n} className={n < q.progress ? 'on' : ''} />)}</span><b>{q.done ? 'Done' : `+${q.points}`}</b></div>)}</section>
    </>
  );
}

// Time as a tuning band: it slides under a fixed needle, and each bus is a station on it.
function Band({ buses, on, tape, onTune }) {
  const [base] = useState(() => Math.floor(Date.now() / 60000) * 60), x = s => (s - base) / 60 * PX, end = Math.max(30, ...buses.map(b => (b.expected - base) / 60)) + 4;
  const settle = () => {
    const el = tape.current, mid = el.scrollLeft;
    const near = buses.reduce((a, b) => !a || Math.abs(x(b.expected) - mid) < Math.abs(x(a.expected) - mid) ? b : a, null);
    if (near) onTune(near.id);
  };
  const some = buses.length > 0;
  useEffect(() => { if (some) tape.current.scrollLeft = x(buses[0].expected); }, [some]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="band"><div className="tape" ref={tape} onScroll={settle} tabIndex={0} aria-label="Buses by time. Scroll to tune.">
      <div style={{ width: end * PX }}>{Array.from({ length: Math.ceil(end) }, (_, m) => { const s = base + m * 60, five = s / 60 % 5 === 0; return <span key={m} className={`t ${five ? 'five' : ''}`} style={{ left: m * PX }}>{five && <em>{clock(s)}</em>}</span>; })}
        {buses.map((b, n) => <button key={b.id} tabIndex={-1} className={`station r${n % 2} ${b.id === on ? 'on' : ''}`} style={{ left: x(b.expected) }} onClick={e => e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })}>{b.line}</button>)}</div>
    </div><i className="hair" aria-hidden="true" /></div>
  );
}

const Board = ({ rows, stop }) => { const { setSheet } = useGame(); return rows.map(d => (
  <button key={d.id} className="dep" disabled={!d.pays || d.mine} onClick={() => setSheet({ kind: 'call', dep: d, stop, back: true })}><b className="line">{d.line}</b><span className="to"><span lang="fi">{d.headsign}</span><small>{clock(d.scheduled)}{d.late ? <em className={d.late > 0 ? 'late' : ''}> {d.late > 0 ? '+' : ''}{d.late}</em> : ''}{d.rivals ? `, ${count(d.rivals, 'rival')}` : ''}</small></span><span className="in">{minutes(d.left)}</span><span className="pays">{d.mine ? 'Called' : d.pays ? `+${d.pays}` : 'Closed'}</span></button>)); };

function Stop({ stop }) {
  const { city, demo, server, setSheet, starred, toggleFavorite, say } = useGame(), { rows, loading, error, lines } = useBoard(stop), [line, setLine] = useState(null), fav = starred(city, stop);
  return (
    <Panel title={stop.name} onClose={() => setSheet(null)}>
      {!demo && <div className="two"><button className="key wide" aria-pressed={fav} onClick={() => toggleFavorite(city, stop).catch(e => say(e.message))}>{fav ? 'Stored' : 'Store stop'}</button>
        {server.state === 'in' && <button className="key wide" onClick={() => setSheet({ kind: 'reminder', stop, city, lines })}>Remind me</button>}</div>}
      {lines.length > 2 && <div className="filters" role="group" aria-label="Show one line">{lines.map(l => <button key={l} className="key" aria-pressed={l === line} onClick={() => setLine(l === line ? null : l)}>{l}</button>)}</div>}
      <div className="glass board"><Board rows={rows.filter(r => !line || r.line === line)} stop={stop} />{!rows.length && <p>{error || (loading ? 'Loading…' : 'No buses coming up')}</p>}</div>
    </Panel>
  );
}

function Find() {
  const { city, setCity, demo, pos, openStop, starred, setSheet } = useGame(), { found, note, busy, near, search, area } = useFinder(), [q, setQ] = useState('');
  return (
    <Panel title="Find a stop" onClose={() => setSheet(null)}>
      <div className="segments" role="group" aria-label="City">{CITIES.map(([v, t]) => <button key={v} aria-pressed={v === city} onClick={() => setCity(v)}>{t}</button>)}</div>
      {demo ? <p>Practice buses are invented and scored separately. Close this panel to tune one in.</p> : <><form className="search" onSubmit={e => { e.preventDefault(); search(q); }}><input value={q} onChange={e => setQ(e.target.value)} placeholder="Stop name or number" aria-label="Stop name or number" enterKeyHint="search" /><button type="button" className="key" onClick={near} disabled={busy}>Near me</button></form>
      {note && <p role="status">{note}</p>}
      <StopMap key={city} city={city} stops={found.stops} me={pos} fit={found.fit} starred={s => starred(city, s)} busy={busy} onStop={s => openStop(city, s)} onArea={area} />
      {found.stops.length > 0 && <div className="glass board">{found.stops.slice(0, 12).map(s => <button key={s.id} className="dep" onClick={() => openStop(city, s)}><span className="to">{s.name}<small>Stop {s.code}</small></span><span className="in">{s.distance != null && metres(s.distance)}</span></button>)}</div>}</>}
    </Panel>
  );
}

function Call({ dep, stop, back }) {
  const { setSheet, setTab } = useGame(), c = useCall(dep, stop, () => { setSheet(null); setTab('rides'); }), [busy, setBusy] = useState(false);
  return (
    <Panel title="Set the trip" onClose={() => setSheet(back ? { kind: 'stop', stop } : null)}>
      <div className="glass order">
        <div className="readout"><b className="big">{dep.line}</b><span className="to"><span lang="fi">{dep.headsign}</span><small>from {stop.name}</small></span></div>
        <dl><div><dt>Leaves</dt><dd>{dayPrefix(dep.scheduled, c.t)}{clock(dep.scheduled)}</dd></div><div><dt>In</dt><dd>{minutes(c.left)}</dd></div>{c.walk != null && <><div><dt>Walk</dt><dd>{minutes(Math.max(60, c.walk))}</dd></div><div className={c.tight ? 'bad' : ''}><dt>Spare</dt><dd>{c.tight ? 'None' : minutes(c.spare)}</dd></div></>}</dl>
        <div className="sum"><span>{c.base} for calling {minutes(c.lead)} ahead{c.streak > 0 && <><br />× {c.times.toFixed(1)} for {count(c.streak, 'catch', 'catches')} in a row</>}{c.double && <><br />× 2 daily double</>}</span><b>+{c.pays}</b></div>
      </div>
      <div className="alu double"><Lever on={c.double} onChange={c.setDouble} disabled={c.doubleUsed} label="Daily double" /><span><b>Daily double</b><small>{c.doubleUsed ? 'Used today. A new one comes at midnight.' : `Pays ${c.usual * 2} instead of ${c.usual}. A miss costs ${c.base}.`}</small></span></div>
      {c.signedOut ? <a className="key wide" href="/auth/sign-in">Sign in to call this bus</a>
        : <Push lit={c.ready} disabled={!c.ready || busy} note={c.base ? `+${c.pays}` : null} onClick={async () => { setBusy(true); try { await c.call(); } catch (e) { c.fail(e); setBusy(false); } }}>{c.base ? 'Call' : 'Too late'}</Push>}
    </Panel>
  );
}

// --- The cluster ---
const ADVICE = { there: 'At the stop', stroll: 'Stroll', walk: 'Walk', jog: 'Jog', run: 'Run', unknown: 'No position' };
function Drive() {
  const { view, setTab } = useGame(), rides = openRides(view), past = pastRides(view);
  return (
    <>
      {rides.map(b => <Cluster key={b.id} b={b} />)}
      {!rides.length && <section className="cluster off"><Dial className="main-dial" value={null} max={20} minor={1} marks={[0, 4, 8, 12, 16, 20]} red={JOG} label="km/h" title="No trip set"><div className="digital"><b>Off</b></div></Dial><p>No bus called. Tune one in and it shows up here.</p><button className="key wide" onClick={() => setTab('play')}>Go to the radio</button></section>}
      {past.length > 0 && <section className="glass log"><h2>Logbook</h2>{past.slice(0, 12).map(b => <div key={b.id}><b className="line">{b.line}</b><span className="to">{b.stop.name}<small>{new Date(b.scheduled * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, {clock(b.scheduled)}</small></span><b className={b.status === 'lost' ? 'bad' : ''}>{b.status === 'won' ? `+${b.won}` : b.status === 'lost' ? b.won || 'Missed' : 'Cancelled'}</b></div>)}</section>}
    </>
  );
}
function Cluster({ b }) {
  const r = useRide(b), [busy, setBusy] = useState(false), act = fn => async () => { setBusy(true); try { await fn(); } catch (e) { r.fail(e); } finally { setBusy(false); } };
  const far = r.metres > 1000, hot = ['jog', 'run'].includes(r.pace);
  return (
    <section className={`cluster ${hot ? 'hot' : ''}`}>
      <Dial className="main-dial" value={r.speed == null ? null : Math.min(20, r.speed)} max={20} minor={1} marks={[0, 4, 8, 12, 16, 20]} red={JOG} label="km/h" title={r.speed == null ? 'Speed needed: unknown' : `You need ${r.speed.toFixed(1)} km/h to make it`}>
        <div className="digital"><b role="timer">{r.left > 0 ? span(r.left) : 'Now'}</b><span>{ADVICE[r.pace]}</span></div></Dial>
      <div className="glass strip"><b className="line">{b.line}</b><span className="to">{b.stop.name}<small>{dayPrefix(b.scheduled, r.t)}{clock(b.expected)}{r.late ? <em className={r.late > 0 ? 'late' : ''}> {r.late > 0 ? '+' : ''}{r.late} min</em> : ''}{b.double && ', double'}</small></span><b className="pays">+{r.pays + (r.sprint ? Core.SPRINT_BONUS : 0)}</b></div>
      <div className="lower">
        <Dial className="small-dial" value={r.metres == null ? null : far ? r.metres / 1000 : r.metres} max={far ? 5 : 1000} minor={far ? .5 : 100} marks={far ? [0, 1, 2, 3, 4, 5] : [0, 200, 400, 600, 800, 1000]} format={x => far ? x : x / 100} label={far ? 'km' : '×100 m'} title={r.metres == null ? 'Distance unknown' : `${metres(r.metres)} to the stop`} />
        <Push data-checkin lit={!r.waiting} className={r.there && !r.waiting ? 'ready' : ''} disabled={r.waiting || busy} note={r.waiting ? `in ${span(r.opensIn)}` : null} onClick={act(r.checkIn)}>Check in</Push>
        <Dial className="small-dial" value={Math.max(0, r.left / 60)} max={r.left > 1800 ? 60 : r.left > 600 ? 30 : 10} minor={r.left > 1800 ? 5 : r.left > 600 ? 2.5 : 1} marks={r.left > 1800 ? [0, 15, 30, 45, 60] : r.left > 600 ? [0, 10, 20, 30] : [0, 2, 4, 6, 8, 10]} red={r.left > 600 ? null : [0, 1]} label="min" title={`${minutes(r.left)} left`} />
      </div>
      {r.demo && <div className="plate demo"><Lever on={r.fake} onChange={r.setFake} label="Pretend I am at the stop" /> Pretend I am at the stop</div>}
      {r.undoLeft > 0 && <button className="key wide" disabled={busy} onClick={act(r.undo)}>Undo this call ({r.undoLeft} s)</button>}
    </section>
  );
}

function Result({ party }) {
  const { setParty, say } = useGame(), { bet } = party, p = usePayoff(party), close = () => setParty(null), all = p.total + (p.ticket?.points || 0), max = Math.max(200, Math.ceil(all / 100) * 100);
  return (
    <Panel title={bet ? `Line ${bet.line}, caught` : 'New badges'} data-result onClose={close}>
      {bet && <><Dial className="main-dial" value={all} max={max} minor={max / 20} marks={[0, .2, .4, .6, .8, 1].map(x => x * max)} label="points" title={`${all} points`}><div className="digital"><b>+{all}</b></div></Dial>
        <div className="glass log">{[...p.lines, ...(p.ticket ? [['First catch today', p.ticket.points]] : [])].map(([k, v]) => <div key={k}><span className="to">{k}</span><b>+{v}</b></div>)}</div>
        <div className="alu tally"><span><b>{count(party.player.dayStreak, 'day')}</b><small>streak</small></span><span><Odometer value={party.player.points} /><small>{p.up ? 'New level: ' : ''}{p.level.title}</small></span></div></>}
      {p.badges.length > 0 && <Emblems list={badgeList({}, p.badges).filter(b => b.got)} />}
      <div className="two">{bet && <button className="key wide" onClick={() => share({ title: 'BussiBet', url: location.origin, text: `Called line ${bet.line} ${minutes(bet.lead)} ahead and caught it.` }, say)}>Share</button>}<button className="key wide strong" onClick={close}>Next bus</button></div>
    </Panel>
  );
}

// --- Rivals ---
const Plates = ({ list }) => { const top = Math.max(1, ...list.map(e => e.score ?? e.points)); return <ol className="grid">{list.map((e, i) => { const n = e.score ?? e.points; return <li key={i} className={e.me ? 'me' : ''}><span className="rank">{e.rank}</span><span className="to">{nameOf(e)}<i style={{ width: `${Math.max(2, n / top * 100)}%` }} /></span><b>{n}</b></li>; })}</ol>; };
function Rivals() {
  const { server, setSheet, say } = useGame(), { list, quick, fail } = useRivals(), l = useLeaders(), t = useNow(30000);
  if (server.state !== 'in') return <p className="plate">{server.state === 'out' ? <><a href="/auth/sign-in">Sign in</a> to duel friends and join the weekly board.</> : 'Rivals are unavailable right now.'}</p>;
  return (
    <>
      {list.map(c => <section key={c.code} className={c.mode === 'duel' ? 'alu duel' : 'glass'}>
        <div className="head"><h2>{c.name}<small>{c.state === 'over' ? 'Finished' : c.state === 'waiting' ? 'Waiting for a rival' : timeLeft(c, t)}</small></h2><button className="key" aria-label={`Options for ${c.name}`} onClick={() => setSheet({ kind: 'manage', c })}>⋯</button></div>
        {c.mode === 'duel' && c.table.length > 1 ? <Balance c={c} /> : <Plates list={c.table} />}
        {c.state !== 'over' && (c.mode !== 'duel' || c.table.length < 2) && <button className="key wide" onClick={() => inviteTo(c, say)}>Invite</button>}</section>)}
      <section className="starts">{[['quick', 'Quick duel'], ['duel', 'Duel a friend'], ['race', 'New race'], ['crew', 'New crew']].map(([m, x]) => <button key={m} className="key" onClick={() => m === 'quick' ? quick().catch(fail) : setSheet({ kind: 'new', mode: m })}>{x}</button>)}<button className="key wide" onClick={() => setSheet({ kind: 'join' })}>Join with a code</button></section>
      <section className="glass"><h2>Leaderboard</h2>
        <div className="segments" role="group" aria-label="Which leaderboard">{l.scopes.map(([v, x]) => <button key={v} aria-pressed={v === l.scope} onClick={() => l.setScope(v)}>{x}</button>)}</div>
        {l.loading ? <p>Loading…</p> : l.top.length ? <Plates list={l.top.some(e => e.me) || !l.me ? l.top : [...l.top, l.me]} /> : <p>{l.failed ? 'Could not load the leaderboard.' : 'Nobody has caught a bus yet.'}</p>}</section>
    </>
  );
}
// A centre-zero meter: the needle leans towards whoever is ahead.
function Balance({ c }) {
  const me = c.table.find(e => e.me), r = c.table.find(e => !e.me), d = r.score - me.score;
  return (
    <div className="balance"><Dial value={Math.max(-100, Math.min(100, d))} min={-100} max={100} minor={10} marks={[-100, -50, 0, 50, 100]} format={Math.abs} sweep={62} title={d ? `${d < 0 ? 'You lead' : `${r.name} leads`} by ${Math.abs(d)}` : 'Level'} />
      <div className="sides"><span><b>{me.score}</b>You</span><p>{d ? `${d < 0 ? 'You lead' : 'You trail'} by ${unit(c, Math.abs(d))}` : 'Level'}</p><span><b>{r.score}</b>{r.name}</span></div></div>
  );
}

// --- Me ---
const Emblems = ({ list }) => <div className="emblems">{list.map(b => <div key={b.id} className={b.got ? 'got' : ''}><span aria-hidden="true"><i>{b.icon}</i></span><b>{b.name}</b></div>)}</div>;
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function Me() {
  const { view, demo, server, setServer, setSheet, save, update, signOut, say } = useGame(), [all, setAll] = useState(false), t = useNow(60000), p = view.player, l = Core.level(p.points), s = Core.dayStreak(p, t);
  const badges = view.stats ? badgeList(view.stats, view.earned) : [], signedIn = server.state === 'in' && !demo, today = dayOf(t), monday = weekOf(t).day;
  const days = new Set(view.bets.filter(b => b.status === 'won').map(b => dayOf(b.settled))); if (p.lastDay) days.add(p.lastDay);
  const flip = (r, enabled) => api(`/api/reminders/${r.id}`, { method: 'PATCH', body: { enabled } }).then(x => setServer(o => ({ ...o, reminders: x.reminders })), e => say(e.message));
  return (
    <>
      <section className="alu owner">
        <div className="head"><h1>{demo ? 'Practice' : view.profile?.name || 'Guest'}<small>Level {l.number}, {l.title}</small></h1>{signedIn && <button className="key" onClick={() => setSheet({ kind: 'profile' })}>Edit</button>}</div>
        <div className="gauges"><Dial className="fuel" value={l.progress} max={1} minor={.125} marks={[0, .5, 1]} format={x => x === 0 ? l.number : x === 1 ? l.number + 1 : '½'} sweep={62} title={l.next ? `${l.next - p.points} points to level ${l.number + 1}` : 'Top level'} />
          <dl className="glass"><div><dt>To next level</dt><dd>{l.next ? l.next - p.points : 0}</dd></div><div><dt>Caught</dt><dd>{p.wins}</dd></div><div><dt>Hit rate</dt><dd>{p.wins + p.losses ? Math.round(p.wins / (p.wins + p.losses) * 100) : 0}%</dd></div></dl></div>
      </section>
      <section className="glass week-panel"><h2>{count(s.days, 'day')} in a row<small>{s.today ? 'Safe for today' : s.days ? 'Catch a bus today to keep it' : 'Catch a bus to start'}</small></h2>
        <div className="week">{'MTWTFSS'.split('').map((d, i) => { const day = addDays(monday, i); return <span key={i} className={`${days.has(day) ? 'on' : ''} ${day === today ? 'today' : ''}`}><i />{d}</span>; })}</div></section>
      <section className="glass"><div className="head"><h2>Badges<small>{badges.filter(b => b.got).length} of {badges.length}</small></h2><button className="key" onClick={() => setAll(!all)}>{all ? 'Fewer' : 'All'}</button></div><Emblems list={all ? badges : badges.filter(b => b.got).slice(0, 8)} /></section>
      {signedIn && <section className="glass switches"><h2>Reminders</h2>{server.reminders.map(r => <div key={r.id}><span className="to">{hhmm(r.minute)}, {r.line ? `line ${r.line}` : 'any line'}<small>{r.stop.name}</small></span><Lever on={r.enabled} onChange={on => flip(r, on)} label={`${hhmm(r.minute)} reminder`} /></div>)}<button className="key wide" onClick={() => setSheet({ kind: 'reminder' })}>Add a reminder</button></section>}
      <section className="glass switches"><h2>Settings</h2><div><span className="to">Sound</span><Lever on={!save.muted} onChange={on => update({ muted: !on })} label="Sound" /></div>{signedIn && <button className="key wide" onClick={signOut}>Sign out</button>}</section>
    </>
  );
}
