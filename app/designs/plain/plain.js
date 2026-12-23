'use client';
// Option 1, Plain: the system font, the system's own controls, one tint, no decoration.
// Three tabs: the bus you called sits on top of the bus list, where you would look for it.
import { useEffect, useRef, useState } from 'react';
import * as Core from '../../../lib/core.js';
import { badgeList } from '../../../lib/badges.js';
import { api } from '../../../lib/client-api.js';
import { useGame, useNow } from '../../game/store.js';
import StopMap from '../../game/stop-map.js';
import { Icon, clock, count, dayPrefix, metres, minutes, share, span } from '../../game/ui.js';
import { CITIES, Design, Panels, Toast, inviteTo, nameOf, openRides, pastRides, timeLeft, unit, useBoard, useCall, useFinder, useLeaders, usePayoff, useQuietLocation, useRide, useRivals, useStops } from '../hooks.js';

export default ({ serverKey }) => <Design serverKey={serverKey}><Shell /></Design>;
const BusIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 17V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11zM5 12h14M7.5 17v2.5M16.5 17v2.5M8.5 14.6h.01M15.5 14.6h.01" /></svg>;
const TABS = [['play', 'Buses', 'bus'], ['compete', 'Rivals', 'compete'], ['me', 'You', 'me']];

function Shell() {
  const { tab, setTab, sheet, party } = useGame(), at = tab === 'rides' ? 'play' : tab;
  useQuietLocation();
  useEffect(() => { scrollTo(0, 0); }, [at]);
  return (
    <>
      <main>{at === 'play' ? <Buses /> : at === 'compete' ? <Rivals /> : <You />}</main>
      <nav aria-label="Main">{TABS.map(([id, text, icon]) => <button key={id} aria-current={at === id ? 'page' : undefined} onClick={() => setTab(id)}>{icon === 'bus' ? <BusIcon /> : <Icon name={icon} size={24} />}{text}</button>)}</nav>
      {sheet?.kind === 'stop' && !party && <Stop key={sheet.stop.id} {...sheet} />}
      {sheet?.kind === 'call' && !party && <Call key={sheet.dep.id} {...sheet} />}
      {party ? <Result party={party} /> : <Panels />}
      <Toast />
    </>
  );
}

function Dialog({ title, onClose, done = 'Close', children, ...rest }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); d.focus(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} tabIndex={-1} {...rest} aria-label={title} className="page" onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
      <header><h2>{title}</h2><button className="link" onClick={onClose}>{done}</button></header>
      {children}
    </dialog>
  );
}
const Row = ({ label, children, note }) => <div className="row"><span>{label}{note && <small>{note}</small>}</span><span className="value">{children}</span></div>;

// --- Buses ---
function Buses() {
  const { view, city, setCity, server, demo } = useGame(), rides = openRides(view), stops = useStops();
  return (
    <>
      <div className="title"><h1>Buses</h1><select value={city} onChange={e => setCity(e.target.value)} aria-label="City">{CITIES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
      {server.state === 'out' && !demo && <p className="hint"><a href="/auth/sign-in">Sign in</a> to call real buses, or choose Practice to try it.</p>}
      {rides.map(b => <Ride key={b.id} b={b} />)}
      {stops.slice(0, 4).map(s => <StopTable key={s.id} stop={s} />)}
      <Find />
    </>
  );
}

function StopTable({ stop }) {
  const { openStop, city } = useGame(), { rows, loading, error } = useBoard(stop);
  const next = rows.filter(r => r.pays).slice(0, 3);
  return (
    <section>
      <h2>{stop.name}{stop.d != null && <small>{metres(stop.d)}</small>}</h2>
      <div className="list">
        {next.map(d => <Departure key={d.id} d={d} stop={stop} />)}
        {!next.length && <p className="row">{error || (loading ? 'Loading…' : 'No buses to call right now')}</p>}
        <button className="row link" onClick={() => openStop(city, stop)}>All departures</button>
      </div>
    </section>
  );
}
function Departure({ d, stop, back }) {
  const { setSheet } = useGame();
  return (
    <button className="row dep" disabled={!d.pays || d.mine} onClick={() => setSheet({ kind: 'call', dep: d, stop, back })}>
      <b className="line">{d.line}</b>
      <span className="to"><span lang="fi">{d.headsign}</span><small>{clock(d.scheduled)}{d.late ? `, ${Math.abs(d.late)} min ${d.late > 0 ? 'late' : 'early'}` : ''}{d.rivals ? `, ${count(d.rivals, 'rival')}` : ''}</small></span>
      <span className="in">{minutes(d.left)}<small>{d.mine ? 'Called' : d.pays ? `${d.pays} points` : 'Closed'}</small></span>
    </button>
  );
}

function Find() {
  const { city, demo, pos, openStop, starred } = useGame(), { found, note, busy, near, search, area } = useFinder(), [q, setQ] = useState('');
  if (demo) return <p className="hint">Practice buses are invented and scored separately.</p>;
  return (
    <section>
      <h2>Find a stop</h2>
      <form className="find" onSubmit={e => { e.preventDefault(); search(q); }}><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Stop name or number" aria-label="Stop name or number" enterKeyHint="search" />
        <button type="button" onClick={near} disabled={busy}>Near me</button></form>
      {note && <p className="hint" role="status">{note}</p>}
      {found.stops.length > 0 && <div className="list">{found.stops.slice(0, 8).map(s => <button key={s.id} className="row" onClick={() => openStop(city, s)}><span>{s.name}<small>Stop {s.code}</small></span><span className="value">{s.distance != null && metres(s.distance)}</span></button>)}</div>}
      <StopMap key={city} city={city} stops={found.stops} me={pos} fit={found.fit} starred={s => starred(city, s)} busy={busy} onStop={s => openStop(city, s)} onArea={area} />
    </section>
  );
}

function Stop({ stop }) {
  const { city, demo, server, setSheet, starred, toggleFavorite, say } = useGame(), { rows, loading, error, lines } = useBoard(stop), [line, setLine] = useState('');
  const fav = starred(city, stop);
  return (
    <Dialog title={stop.name} onClose={() => setSheet(null)}>
      {!demo && <div className="list">
        <label className="row">Show on Buses<input type="checkbox" switch="" checked={fav} onChange={() => toggleFavorite(city, stop).catch(e => say(e.message))} /></label>
        {lines.length > 1 && <label className="row">Line<select value={line} onChange={e => setLine(e.target.value)}><option value="">All lines</option>{lines.map(l => <option key={l}>{l}</option>)}</select></label>}
        {server.state === 'in' && <button className="row link" onClick={() => setSheet({ kind: 'reminder', stop, city, lines })}>Add a reminder</button>}
      </div>}
      <div className="list">{rows.filter(r => !line || r.line === line).map(d => <Departure key={d.id} d={d} stop={stop} back />)}
        {!rows.length && <p className="row">{error || (loading ? 'Loading…' : 'No buses coming up')}</p>}</div>
    </Dialog>
  );
}

function Call({ dep, stop, back }) {
  const { setSheet, setTab, demo } = useGame();
  const c = useCall(dep, stop, () => { setSheet(null); setTab('play'); scrollTo(0, 0); }), [busy, setBusy] = useState(false);
  return (
    <Dialog title={`Line ${dep.line}`} done="Cancel" onClose={() => setSheet(back ? { kind: 'stop', stop } : null)}>
      <p className="lead" lang="fi">{dep.headsign}</p>
      <div className="list">
        <Row label="From">{stop.name}</Row>
        <Row label="Leaves">{dayPrefix(dep.scheduled, c.t)}{clock(dep.scheduled)}, in {minutes(c.left)}</Row>
        {c.walk != null && <Row label="Walk">{minutes(Math.max(60, c.walk))}, {metres(c.metres)}</Row>}
        {c.walk != null && <Row label="Time to spare"><span className={c.tight ? 'bad' : ''}>{c.tight ? 'None' : minutes(c.spare)}</span></Row>}
      </div>
      <div className="list">
        <Row label={`Calling ${minutes(c.lead)} ahead`}>{c.base}</Row>
        {c.streak > 0 && <Row label={`${count(c.streak, 'catch', 'catches')} in a row`}>× {c.times.toFixed(1)}</Row>}
        <label className="row"><span>Daily double<small>{c.doubleUsed ? 'Used today' : `Pays twice, but a miss costs ${c.base}`}</small></span><input type="checkbox" switch="" checked={c.double} disabled={c.doubleUsed} onChange={e => c.setDouble(e.target.checked)} /></label>
        <div className="row total"><span>Pays</span><b>{c.pays} points</b></div>
      </div>
      {dep.rivals > 0 && <p className="hint">{count(dep.rivals, 'other player has', 'other players have')} called this bus. First to check in gets 10 extra.</p>}
      {c.signedOut ? <a className="main" href="/auth/sign-in">Sign in to call this bus</a>
        : <button className="main" disabled={!c.ready || busy} onClick={async () => { setBusy(true); try { await c.call(); } catch (e) { c.fail(e); setBusy(false); } }}>{c.base ? 'Call this bus' : 'Too late for this one'}</button>}
      <p className="hint center">Be within {Core.RADIUS} m of the stop to check in{demo ? ', or pretend to be' : ''}. Opens 10 minutes before the bus.</p>
    </Dialog>
  );
}

const ADVICE = { there: 'You are at the stop', stroll: 'You have plenty of time', walk: 'Walk now', jog: 'Jog to make it', run: 'Run to make it', unknown: 'Go to the stop to check in' };
function Ride({ b }) {
  const r = useRide(b), [busy, setBusy] = useState(false), act = fn => async () => { setBusy(true); try { await fn(); } catch (e) { r.fail(e); } finally { setBusy(false); } };
  return (
    <section className="ride">
      <h2>Your bus</h2>
      <div className="list">
        <div className="count"><span>Line {b.line}, {b.stop.name}</span><b role="timer">{r.left > 0 ? span(r.left) : 'Now'}</b><span className={['jog', 'run'].includes(r.pace) ? 'bad' : ''}>{ADVICE[r.pace]}</span></div>
        <Row label="Leaves" note={r.late ? `${Math.abs(r.late)} min ${r.late > 0 ? 'late' : 'early'}` : null}>{dayPrefix(b.scheduled, r.t)}{clock(b.expected)}</Row>
        {r.metres != null && !r.there && <Row label="Distance">{metres(r.metres)}, {minutes(Math.max(60, r.walk))} walk</Row>}
        <Row label="Pays" note={b.double ? 'Daily double' : r.sprint ? 'Last-minute bonus' : null}>{r.pays + (r.sprint ? Core.SPRINT_BONUS : 0)} points</Row>
        {r.demo && <label className="row">Pretend I am at the stop<input type="checkbox" switch="" checked={r.fake} onChange={e => r.setFake(e.target.checked)} /></label>}
      </div>
      <button className="main" disabled={r.waiting || busy} onClick={act(r.checkIn)}>{r.waiting ? `Check-in opens in ${span(r.opensIn)}` : 'Check in'}</button>
      {r.undoLeft > 0 && <button className="link center" disabled={busy} onClick={act(r.undo)}>Undo ({r.undoLeft} s)</button>}
    </section>
  );
}

function Result({ party }) {
  const { setParty, say } = useGame(), { bet } = party, p = usePayoff(party), close = () => setParty(null);
  return (
    <Dialog title={bet ? `Line ${bet.line} caught` : 'New badges'} done="Done" data-result onClose={close}>
      {bet && <><p className="sum">{p.total + (p.ticket?.points || 0)}<small>points</small></p>
        <div className="list">{[...p.lines, ...(p.ticket ? [['First catch today', p.ticket.points]] : [])].map(([k, v]) => <Row key={k} label={k}>{v}</Row>)}</div>
        <div className="list">
          <Row label="Streak">{count(party.player.dayStreak, 'day')}</Row>
          <div className="row bar"><span>{p.up ? 'New level' : 'Level'} {p.level.number}, {p.level.title}</span>{p.level.next && <span className="value">{p.level.next - party.player.points} to go</span>}<progress value={p.level.progress} aria-label="Level progress" /></div>
        </div></>}
      {p.badges.length > 0 && <div className="list">{badgeList({}, p.badges).filter(b => b.got).map(b => <Row key={b.id} label={b.name} note={b.text}>New badge</Row>)}</div>}
      <button className="main" onClick={close}>Done</button>
      {bet && <button className="link center" onClick={() => share({ title: 'BussiBet', url: location.origin, text: `Called line ${bet.line} ${minutes(bet.lead)} ahead and caught it.` }, say)}>Share</button>}
    </Dialog>
  );
}

// --- Rivals ---
const Standings = ({ list }) => <table><tbody>{list.map((e, i) => <tr key={i} className={e.me ? 'me' : ''}><td>{e.rank}</td><td>{nameOf(e)}</td><td>{e.score ?? e.points}</td></tr>)}</tbody></table>;
function Rivals() {
  const { server, setSheet, say } = useGame(), { list, feed, quick, fail } = useRivals(), l = useLeaders(), t = useNow(30000);
  if (server.state !== 'in') return <><div className="title"><h1>Rivals</h1></div><p className="hint">{server.state === 'out' ? <><a href="/auth/sign-in">Sign in</a> to duel friends and join the weekly board.</> : 'Rivals are unavailable right now.'}</p></>;
  return (
    <>
      <div className="title"><h1>Rivals</h1>
        <select className="menu" value="" aria-label="Start something new" onChange={e => { const v = e.target.value; v === 'quick' ? quick().catch(fail) : setSheet(v === 'join' ? { kind: 'join' } : { kind: 'new', mode: v }); }}>
          <option value="" disabled>New</option><option value="quick">Quick duel with a stranger</option><option value="duel">Duel a friend</option><option value="race">Race, up to 20 players</option><option value="crew">Crew, scored weekly</option><option value="join">Join with a code</option></select></div>
      {list.map(c => <section key={c.code}><h2>{c.name}<small>{c.state === 'over' ? 'Finished' : c.state === 'waiting' ? 'Waiting for a rival' : timeLeft(c, t)}</small></h2>
        <div className="list"><Standings list={c.table} />
          <div className="row pair">{c.state === 'on' && c.mode === 'duel' ? <span className="quiet">{lead(c)}</span> : <button className="link" onClick={() => inviteTo(c, say)}>Invite</button>}<button className="link" onClick={() => setSheet({ kind: 'manage', c })}>Options</button></div></div></section>)}
      <section><h2>Leaderboard</h2>
        <div className="list"><label className="row">Show<select value={l.scope} onChange={e => l.setScope(e.target.value)}>{l.scopes.map(([v, x]) => <option key={v} value={v}>{x}</option>)}</select></label>
          {l.loading ? <p className="row">Loading…</p> : l.top.length ? <Standings list={l.top.some(e => e.me) || !l.me ? l.top : [...l.top, l.me]} /> : <p className="row">{l.failed ? 'Could not load the leaderboard.' : 'Nobody has caught a bus yet.'}</p>}</div>
        {l.above && <p className="hint">{l.above.points - l.me.points + 1} points to pass {l.above.name}</p>}</section>
      {feed.length > 0 && <section><h2>Crew activity</h2><div className="list">{feed.map((f, i) => <Row key={i} label={`${nameOf(f)} caught line ${f.line}`}>{f.points}</Row>)}</div></section>}
    </>
  );
}
const lead = c => { const me = c.table.find(e => e.me), r = c.table.find(e => !e.me), d = me.score - r.score; return d ? `You ${d > 0 ? 'lead' : 'trail'} by ${unit(c, Math.abs(d))}` : 'Level'; };

// --- You ---
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const DAYS = { 31: 'Weekdays', 96: 'Weekends', 127: 'Every day' };
function You() {
  const { view, demo, server, setServer, setSheet, save, update, signOut, say } = useGame(), t = useNow(60000), p = view.player, l = Core.level(p.points), s = Core.dayStreak(p, t);
  const badges = view.stats ? badgeList(view.stats, view.earned) : [], signedIn = server.state === 'in' && !demo;
  const flip = (r, enabled) => api(`/api/reminders/${r.id}`, { method: 'PATCH', body: { enabled } }).then(x => setServer(o => ({ ...o, reminders: x.reminders })), e => say(e.message));
  return (
    <>
      <div className="title"><h1>{demo ? 'Practice' : view.profile?.name || 'Guest'}</h1>{signedIn && <button className="link" onClick={() => setSheet({ kind: 'profile' })}>Edit</button>}</div>
      {server.state === 'out' && !demo && <p className="hint"><a href="/auth/sign-in">Sign in</a> to keep points and streaks.</p>}
      <div className="list">
        <div className="row bar"><span>Level {l.number}, {l.title}</span><span className="value">{p.points} points</span><progress value={l.progress} aria-label="Level progress" />{l.next && <small>{l.next - p.points} points to level {l.number + 1}</small>}</div>
        <Row label="Streak" note={s.today ? 'Safe for today' : s.days ? 'Catch a bus today to keep it' : null}>{count(s.days, 'day')}</Row>
        <Row label="Streak shields">{p.shields}</Row>
        <Row label="Buses caught">{p.wins} of {p.wins + p.losses}</Row>
      </div>
      <section><h2>Today</h2><div className="list">{view.quests.map(q => <Row key={q.id} label={q.text} note={q.target > 1 && !q.done ? `${q.progress} of ${q.target}` : null}>{q.done ? 'Done' : `${q.points} points`}</Row>)}</div></section>
      {signedIn && <section><h2>Reminders</h2><div className="list">{server.reminders.map(r => <label key={r.id} className="row"><span>{hhmm(r.minute)}, {r.line ? `line ${r.line}` : 'any line'}<small>{r.stop.name}, {(DAYS[r.days] || 'some days').toLowerCase()}</small></span><input type="checkbox" switch="" checked={r.enabled} onChange={e => flip(r, e.target.checked)} /></label>)}
        <button className="row link" onClick={() => setSheet({ kind: 'reminder' })}>Add a reminder</button></div></section>}
      <section><h2>Badges<small>{badges.filter(b => b.got).length} of {badges.length}</small></h2>
        <div className="list"><details><summary className="row">Earned</summary>{badges.filter(b => b.got).map(b => <Row key={b.id} label={b.name} note={b.text} />)}</details><details><summary className="row">Still to earn</summary>{badges.filter(b => !b.got).map(b => <Row key={b.id} label={b.name} note={b.text}>{b.stat !== 'longest' && b.target > 1 ? `${b.value} of ${b.target}` : ''}</Row>)}</details></div></section>
      <section><h2>History</h2><div className="list"><details><summary className="row">Last 30 buses</summary>{pastRides(view).map(b => <Row key={b.id} label={`Line ${b.line}, ${b.stop.name}`} note={`${new Date(b.scheduled * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${clock(b.scheduled)}`}>{b.status === 'won' ? b.won : b.status === 'lost' ? b.won || 'Missed' : 'Cancelled'}</Row>)}</details></div></section>
      <section><h2>Settings</h2><div className="list"><label className="row">Sound<input type="checkbox" switch="" checked={!save.muted} onChange={e => update({ muted: !e.target.checked })} /></label>{signedIn && <button className="row link" onClick={signOut}>Sign out</button>}</div></section>
    </>
  );
}
