'use client';
// Option 3, Line: one thick line runs through the whole app. At home it is the road ahead: you stand at the
// bottom, buses come down it towards you, and the further up you reach, the more a call pays.
// Colour is the state: pink is calm, orange is hurry, red is run, blue is you.
import { useEffect, useRef, useState } from 'react';
import * as Core from '../../../lib/core.js';
import { badgeList } from '../../../lib/badges.js';
import { api } from '../../../lib/client-api.js';
import { addDays, dayOf, weekOf } from '../../../lib/calendar.js';
import { play } from '../../../lib/fx.js';
import { useGame, useNow } from '../../game/store.js';
import StopMap from '../../game/stop-map.js';
import { Icon, Star, clock, count, metres, minutes, share, span } from '../../game/ui.js';
import { CITIES, Design, Panels, Toast, inviteTo, nameOf, openRides, pastRides, timeLeft, unit, useBoard, useCall, useFinder, useLeaders, usePayoff, useQuietLocation, useRide, useRivals, useStops } from '../hooks.js';

export default ({ serverKey }) => <Design serverKey={serverKey}><Shell /></Design>;
const TABS = [['play', 'Road'], ['rides', 'Ride'], ['compete', 'Rivals'], ['me', 'Me']];

function Shell() {
  const { tab, setTab, sheet, setSheet, party, openBets } = useGame();
  const [stop, setStop] = useState(null);     // a stop picked on the map; the road shows it like any other
  useQuietLocation();
  useEffect(() => { scrollTo(0, 0); }, [tab]);
  useEffect(() => { if (sheet?.kind === 'stop') { setStop(sheet.stop); setTab('play'); setSheet(null); } }, [sheet, setSheet, setTab]);
  return (
    <>
      {tab === 'play' ? <Road guest={stop} setGuest={setStop} /> : tab === 'rides' ? <Rides /> : tab === 'compete' ? <Rivals /> : <Me />}
      <nav aria-label="Main">{TABS.map(([id, text]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}><i>{id === 'rides' && openBets > 0 ? openBets : ''}</i>{text}</button>)}</nav>
      {sheet?.kind === 'find' && !party && <Find />}
      {sheet?.kind === 'call' && !party && <Call key={sheet.dep.id} {...sheet} />}
      {party ? <Result party={party} /> : <Panels />}
      <Toast />
    </>
  );
}
function Panel({ title, className = '', onClose, children, ...rest }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); d.focus(); return () => d.close(); }, []);
  return <dialog ref={ref} tabIndex={-1} aria-label={title} className={`panel ${className}`} {...rest} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>{children}</dialog>;
}
const Close = props => <button className="round" aria-label="Close" {...props}><Icon name="close" /></button>;

// --- The road ahead ---
const STEP = 76, PER_MIN = 13; // px: closest two buses may stand, and the length of a minute
function Road({ guest, setGuest }) {
  const { city, demo, server, setSheet, setTab, starred, toggleFavorite, say, view } = useGame(), mine = useStops(), t = useNow(5000);
  const stops = guest && !mine.some(s => s.id === guest.id) ? [guest, ...mine] : mine, [pick, setPick] = useState(null);
  const at = Math.max(0, stops.findIndex(s => s.id === (pick || guest?.id))), stop = stops[at], { rows, loading, error } = useBoard(stop);
  const buses = rows.filter(r => r.pays || r.mine), s = Core.dayStreak(view.player, t), go = n => { const x = stops[(at + n + stops.length) % stops.length]; setPick(x.id); if (guest && x.id !== guest.id) setGuest(null); };
  const walk = stop?.d == null ? null : Core.walkTime(stop.d), next = openRides(view)[0], top = Math.max(1, ...buses.map(b => b.pays));
  let last = 0;
  return (
    <main className="road-page">
      <header>
        <div className="top"><p>{s.days ? <><b>{count(s.days, 'day')}</b>{s.today ? ' and safe' : ', catch one today'}</> : <b>No streak yet</b>}</p><p><b>{view.player.points}</b> points</p></div>
        <h1>{stop ? stop.name.replace(/\s*\(.*/, '') : 'Pick a stop'}</h1>
        <div className="tools">
          {stops.length > 1 && <><button className="round" onClick={() => go(-1)} aria-label="Previous stop"><Icon name="chevron" /></button><button className="round" onClick={() => go(1)} aria-label="Next stop"><Icon name="chevron" /></button></>}
          {stop && !demo && <button className="round" aria-pressed={starred(city, stop)} aria-label="Keep this stop" onClick={() => toggleFavorite(city, stop).catch(e => say(e.message))}><Star on={starred(city, stop)} size={22} /></button>}
          {stop && server.state === 'in' && !demo && <button className="round" aria-label="Remind me" onClick={() => setSheet({ kind: 'reminder', stop, city })}><Icon name="bell" /></button>}
          <button className="pill" onClick={() => setSheet({ kind: 'find' })}>Find a stop</button>
        </div>
      </header>
      <div className="road" key={stop?.id} tabIndex={0} aria-label="Buses by time, the nearest at the bottom">
        <ol>
          <li className="here"><span className="when" /><span className="face">{view.profile?.avatar || '🦊'}</span><p>{server.state === 'out' && !demo ? <><a href="/auth/sign-in">Sign in</a> to call real buses</> : stop?.d != null ? <><b>{metres(stop.d)} away</b><br />{minutes(Math.max(60, walk))} on foot</> : <b>You are here</b>}</p></li>
          {buses.map(b => {
            const y = Math.max(last + STEP, 40 + b.left / 60 * PER_MIN), gap = y - last - STEP; last = y;
            return <li key={b.id} style={{ marginBottom: gap }}><button className={`bus ${b.mine ? 'mine' : ''}`} data-call={b.mine ? undefined : ''} onClick={() => b.mine ? setTab('rides') : setSheet({ kind: 'call', dep: b, stop })}>
              <span className="when"><b>{minutes(b.left).replace(' min', '')}</b>min</span><span className="block">{b.line}</span>
              <span className="where"><b style={{ fontSize: b.mine ? 26 : 20 + 26 * (b.pays / top) }}>{b.mine ? 'Called' : `+${b.pays}`}</b><span lang="fi">{b.headsign}</span>{(walk != null && walk > b.left || b.rivals > 0) && !b.mine && <em>{walk > b.left ? 'Too far to walk' : count(b.rivals, 'rival')}</em>}</span></button></li>;
          })}
          {!buses.length && <li className="none"><p>{!stop ? 'Find the stop you use most and star it. Its buses will come down this road.' : error || (loading ? 'Looking up the road…' : 'Nothing on the road right now.')}</p></li>}
        </ol>
      </div>
      {next && <button className="next" onClick={() => setTab('rides')}>Line {next.line} in <b>{minutes(next.expected - t)}</b><Icon name="chevron" size={20} /></button>}
    </main>
  );
}

function Find() {
  const { city, setCity, demo, pos, openStop, starred, setSheet } = useGame(), { found, note, busy, near, search, area } = useFinder(), [q, setQ] = useState('');
  return (
    <Panel title="Find a stop" onClose={() => setSheet(null)}>
      <div className="top"><h2>Find a stop</h2><Close onClick={() => setSheet(null)} /></div>
      <div className="segments" role="group" aria-label="City">{CITIES.map(([v, t]) => <button key={v} aria-pressed={v === city} onClick={() => setCity(v)}>{t}</button>)}</div>
      {demo ? <p>Practice buses are invented and scored separately.</p> : <><form className="search" onSubmit={e => { e.preventDefault(); search(q); }}><input value={q} onChange={e => setQ(e.target.value)} placeholder="Stop name or number" aria-label="Stop name or number" enterKeyHint="search" /><button type="button" className="pill" onClick={near} disabled={busy}>Near me</button></form>
        {note && <p role="status">{note}</p>}
        <StopMap key={city} city={city} stops={found.stops} me={pos} fit={found.fit} starred={s => starred(city, s)} busy={busy} onStop={s => openStop(city, s)} onArea={area} />
        <div>{found.stops.slice(0, 12).map(s => <button key={s.id} className="row" onClick={() => openStop(city, s)}><span className="grow"><b>{s.name}</b><small>Stop {s.code}</small></span>{s.distance != null && metres(s.distance)}</button>)}</div></>}
    </Panel>
  );
}

// The call: now, the moment you reach the stop, and the bus, set out along the line at their true distances.
function Call({ dep, stop }) {
  const { setSheet, setTab } = useGame(), c = useCall(dep, stop, () => { setSheet(null); setTab('rides'); }), [busy, setBusy] = useState(false), close = () => setSheet(null);
  const known = c.walk != null, reach = known ? Math.max(.14, Math.min(.86, c.walk / Math.max(1, c.left))) : null;
  return (
    <Panel title={`Call line ${dep.line}`} className="call" onClose={close}>
      <div className="top"><h2><span className="block">{dep.line}</span><span lang="fi">{dep.headsign}</span></h2><Close onClick={close} /></div>
      <div className={`plan ${c.tight ? 'tight' : ''}`} role="img" aria-label={known ? `${minutes(c.walk)} walk, then ${c.tight ? 'no time' : minutes(c.spare)} to spare` : `Leaves in ${minutes(c.left)}`}>
        <span className="track"><i style={{ width: `${(known ? c.tight ? 1 : reach : 0) * 100}%` }} /></span>
        <span className="p" style={{ left: 0 }}><i /><b>{clock(c.t)}</b>Now</span>
        {known && !c.tight && <span className="p mid" style={{ left: `${reach * 100}%` }}><i /><b>{clock(c.t + c.walk)}</b>You arrive</span>}
        <span className="p end" style={{ left: '100%' }}><i /><b>{clock(dep.expected)}</b>Bus</span>
      </div>
      <p>{!known ? `Leaves ${stop.name} in ${minutes(c.left)}.` : c.tight ? `It is ${minutes(c.walk)} to ${stop.name} on foot. You would have to run.` : `${minutes(Math.max(60, c.walk))} on foot to ${stop.name}, then ${minutes(c.spare)} to spare.`}</p>
      <div className="pays"><strong>+{c.pays}</strong><p>{c.base} for calling {minutes(c.lead)} ahead{c.streak > 0 && <><br />× {c.times.toFixed(1)} for {count(c.streak, 'catch', 'catches')} in a row</>}{c.double && <><br />× 2 daily double</>}{dep.rivals > 0 && <><br />+10 if you beat {count(dep.rivals, 'rival')} to it</>}</p></div>
      <label className="switch"><span className="grow"><b>Daily double</b><small>{c.doubleUsed ? 'Used today. Back at midnight.' : `Pays ${c.usual * 2}. A miss costs you ${c.base}.`}</small></span><input type="checkbox" role="switch" checked={c.double} disabled={c.doubleUsed} onChange={e => c.setDouble(e.target.checked)} /><i /></label>
      {c.signedOut ? <a className="big-button" href="/auth/sign-in">Sign in to call it</a>
        : <button className="big-button" disabled={!c.ready || busy} onClick={async () => { setBusy(true); try { await c.call(); } catch (e) { c.fail(e); setBusy(false); } }}>{c.base ? `Call the ${dep.line}` : 'Too late for this one'}</button>}
    </Panel>
  );
}

// --- The ride: the bus comes down, you go up, and you meet at the stop ---
const WORD = { there: 'Made it', stroll: 'Stroll', walk: 'Walk', jog: 'Jog', run: 'Run!', unknown: 'Go' };
function Rides() {
  const { view, setTab } = useGame(), rides = openRides(view), past = pastRides(view), [at, setAt] = useState(0), b = rides[Math.min(at, rides.length - 1)];
  return (
    <main className="rides">
      {b ? <Ride key={b.id} b={b} more={rides.length > 1 && <div className="segments">{rides.map((r, i) => <button key={r.id} aria-pressed={r === b} onClick={() => setAt(i)}>{r.line} at {clock(r.expected)}</button>)}</div>} />
        : <section className="nothing"><h1>No bus called</h1><p>Reach up the road, pick one, and race it to the stop.</p><button className="big-button" onClick={() => setTab('play')}>Look up the road</button></section>}
      {past.length > 0 && <section className="past"><h2>Behind you</h2>{past.slice(0, 12).map(b => <div key={b.id} className="row"><span className="block small">{b.line}</span><span className="grow"><b>{b.stop.name}</b><small>{new Date(b.scheduled * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, {clock(b.scheduled)}</small></span><b>{b.status === 'won' ? `+${b.won}` : b.status === 'lost' ? b.won || 'Missed' : 'Cancelled'}</b></div>)}</section>}
    </main>
  );
}
function Ride({ b, more }) {
  const { view } = useGame(), r = useRide(b), [busy, setBusy] = useState(false), act = fn => async () => { setBusy(true); try { await fn(); } catch (e) { r.fail(e); } finally { setBusy(false); } };
  useEffect(() => { document.documentElement.dataset.pace = r.pace; return () => { delete document.documentElement.dataset.pace; }; }, [r.pace]);
  const bus = 1 - Math.min(1, Math.max(0, r.left / 720)), you = r.metres == null ? null : r.there ? 0 : Math.min(1, r.metres / 800);
  return (
    <section className={`ride ${r.pace}`}>
      <div className="lane" aria-hidden="true"><span className="ring" /><span className="block" style={{ top: `calc(${8 + bus * 35}% - 26px)` }}>{b.line}</span>{you != null && <span className="face" style={{ top: `calc(${r.there ? 50 : 61 + you * 31}% - 26px)` }}>{view.profile?.avatar || '🦊'}</span>}</div>
      <div className="say">
        {more}
        <p className="stop"><b>{b.stop.name.replace(/\s*\(.*/, '')}</b><br />{clock(b.expected)}{r.late ? `, ${Math.abs(r.late)} min ${r.late > 0 ? 'late' : 'early'}` : ''}</p>
        <p className="time" role="timer">{r.left > 0 ? span(r.left) : '0:00'}</p>
        <p className="word">{WORD[r.pace]}</p>
        <p className="far">{r.there ? 'You are at the stop.' : r.metres == null ? 'Check in when you reach the stop.' : <><b>{metres(r.metres)}</b> to go{r.spare >= 60 ? `, ${minutes(r.spare)} to spare` : ''}</>}</p>
        <button className="big-button" data-checkin="" disabled={r.waiting || busy} onClick={act(r.checkIn)}>{r.waiting ? `Opens in ${span(r.opensIn)}` : `Check in, +${r.pays + (r.sprint ? Core.SPRINT_BONUS : 0)}`}</button>
        {r.demo && <label className="switch"><span className="grow">Pretend I am at the stop</span><input type="checkbox" role="switch" checked={r.fake} onChange={e => r.setFake(e.target.checked)} /><i /></label>}
        {r.undoLeft > 0 && <button className="undo" disabled={busy} onClick={act(r.undo)}>Undo this call ({r.undoLeft} s)</button>}
      </div>
    </section>
  );
}

// The pay-off: every bonus is a station, and the total is the terminus.
function Result({ party }) {
  const { setParty, say } = useGame(), { bet } = party, p = usePayoff(party), close = () => setParty(null), [open, setOpen] = useState(false), all = p.total + (open ? p.ticket.points : 0);
  return (
    <Panel title={bet ? 'You caught it' : 'New badges'} className="caught" data-result onClose={close}>
      <h2>{bet ? bet.sprint ? 'Just in time' : 'Caught it' : 'New badge'}</h2>
      {bet && <><p className="total">+{all}</p>
        <ol className="stations">{p.lines.map(([k, v], i) => <li key={k} style={{ animationDelay: `${.15 + i * .1}s` }}><i /><span className="grow">{k}</span><b>+{v}</b></li>)}
          {p.ticket && <li className="gift"><i />{open ? <><span className="grow">First catch of the day</span><b>+{p.ticket.points}</b></> : <button data-open="" onClick={() => { setOpen(true); play('reward'); }}>One more: open today&apos;s mystery ticket</button>}</li>}
          <li className="end"><i /><span className="grow"><b>{p.up ? 'New level: ' : ''}{p.level.title}</b><small>{count(party.player.dayStreak, 'day')} in a row{p.level.next ? `, ${p.level.next - party.player.points} points to level ${p.level.number + 1}` : ''}</small></span></li></ol></>}
      {p.badges.length > 0 && <Badges list={badgeList({}, p.badges).filter(b => b.got)} />}
      <div className="foot">{bet && <button className="pill" onClick={() => share({ title: 'BussiBet', url: location.origin, text: `Called line ${bet.line} ${minutes(bet.lead)} ahead and caught it.` }, say)}>Share</button>}<button className="big-button" onClick={close}>Next bus</button></div>
    </Panel>
  );
}

// --- Rivals: everyone is a line, and the score is how far it has got ---
const Lanes = ({ list }) => { const top = Math.max(1, ...list.map(e => e.score)); return <div className="lanes">{[...list].sort((a, b) => a.rank - b.rank).map((e, i) => <div key={i} className={e.me ? 'me' : ''}><b>{e.score}</b><span className="face">{e.avatar}</span><i style={{ height: 12 + Math.max(0, e.score) / top * 128 }} /><span>{nameOf(e)}</span></div>)}</div>; };
function Rivals() {
  const { server, setSheet, say } = useGame(), { list, feed, quick, fail } = useRivals(), l = useLeaders(), t = useNow(30000);
  const verdict = c => { const me = c.table.find(e => e.me), r = c.table.find(e => !e.me), d = r ? me.score - r.score : 0; return !r ? 'Waiting for a rival' : d ? `${d > 0 ? 'You lead' : 'You trail'} by ${Math.abs(d)}` : 'Dead level'; };
  const place = c => { const me = c.table.find(e => e.me), up = c.table.filter(e => e.score > me.score).at(-1); return up ? `${unit(c, up.score - me.score)} behind ${up.name}` : 'You are out in front'; };
  if (server.state !== 'in') return <main className="page"><h1>Rivals</h1><p>{server.state === 'out' ? <><a href="/auth/sign-in">Sign in</a> to duel friends and join the weekly board.</> : 'Rivals are unavailable right now.'}</p></main>;
  return (
    <main className="page">
      {list.map(c => <section key={c.code} className="race"><div className="top"><div><h2>{c.mode === 'duel' ? verdict(c) : place(c)}</h2><p>{c.name}, {c.state === 'over' ? 'finished' : c.state === 'waiting' ? 'not started' : timeLeft(c, t)}</p></div><button className="round" aria-label={`Options for ${c.name}`} onClick={() => setSheet({ kind: 'manage', c })}>⋯</button></div>
        <Lanes list={c.table} />{c.state !== 'over' && (c.mode !== 'duel' || c.table.length < 2) && <button className="pill" onClick={() => inviteTo(c, say)}>Invite someone</button>}</section>)}
      <section><h2>Start something</h2><div className="starts">{[['quick', 'Quick duel'], ['duel', 'Duel a friend'], ['race', 'New race'], ['crew', 'New crew']].map(([m, x]) => <button key={m} className="pill" onClick={() => m === 'quick' ? quick().catch(fail) : setSheet({ kind: 'new', mode: m })}>{x}</button>)}<button className="pill" onClick={() => setSheet({ kind: 'join' })}>Join with a code</button></div></section>
      <section><h2>{l.above ? `${l.above.points - l.me.points + 1} points to pass ${l.above.name}` : 'Leaderboard'}</h2>
        <div className="segments" role="group" aria-label="Which leaderboard">{l.scopes.map(([v, x]) => <button key={v} aria-pressed={v === l.scope} onClick={() => l.setScope(v)}>{x}</button>)}</div>
        {l.loading ? <p>Loading…</p> : !l.top.length ? <p>{l.failed ? 'Could not load the leaderboard.' : 'Nobody has caught a bus yet.'}</p>
          : <ol className="ladder">{(l.top.some(e => e.me) || !l.me ? l.top : [...l.top, l.me]).map((e, i) => <li key={i} className={e.me ? 'me' : ''}><i style={{ width: `${Math.max(4, e.points / l.top[0].points * 52)}%` }} /><span className="face">{e.avatar}</span><span className="grow"><b>{nameOf(e)}</b></span><b>{e.points}</b></li>)}</ol>}</section>
      {feed.length > 0 && <section><h2>Crew news</h2>{feed.map((f, i) => <div key={i} className="row"><span className="block small">{f.line}</span><span className="grow">{nameOf(f)} caught it{f.sprint ? ' at the last second' : ''}</span><b>+{f.points}</b></div>)}</section>}
    </main>
  );
}

// --- Me ---
const Badges = ({ list }) => <div className="badges">{list.map(b => <div key={b.id} className={b.got ? 'got' : ''}><span className="face" aria-hidden="true">{b.icon}</span><b>{b.name}</b></div>)}</div>;
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function Me() {
  const { view, demo, server, setServer, setSheet, save, update, signOut, say } = useGame(), [all, setAll] = useState(false), t = useNow(60000), p = view.player, l = Core.level(p.points), s = Core.dayStreak(p, t);
  const badges = view.stats ? badgeList(view.stats, view.earned) : [], signedIn = server.state === 'in' && !demo, today = dayOf(t), monday = weekOf(t).day;
  const days = new Set(view.bets.filter(b => b.status === 'won').map(b => dayOf(b.settled))); if (p.lastDay) days.add(p.lastDay);
  const flip = (r, enabled) => api(`/api/reminders/${r.id}`, { method: 'PATCH', body: { enabled } }).then(x => setServer(o => ({ ...o, reminders: x.reminders })), e => say(e.message));
  return (
    <main className="page">
      <section className="who"><div className="top"><h1>{demo ? 'Practice' : view.profile?.name || 'Guest'}</h1>{signedIn && <button className="pill" onClick={() => setSheet({ kind: 'profile' })}>Edit</button>}</div>
        <p><b>{l.title}</b>{l.next && `, ${l.next - p.points} points to level ${l.number + 1}`}</p>
        <div className="level" role="img" aria-label={`Level ${l.number}, ${Math.round(l.progress * 100)}% of the way to the next`}><span className="a">{l.number}</span><span className="face" style={{ left: `calc(${14 + l.progress * 66}% - 26px)` }}>{view.profile?.avatar || '🦊'}</span><i style={{ width: `${14 + l.progress * 66}%` }} /><span className="b">{l.number + 1}</span></div>
        <dl>{[[p.points, 'points'], [p.wins, 'caught'], [`${p.wins + p.losses ? Math.round(p.wins / (p.wins + p.losses) * 100) : 0}%`, 'hit rate'], [p.best, 'best run']].map(([v, k]) => <div key={k}><dd>{v}</dd><dt>{k}</dt></div>)}</dl></section>
      <section><h2>{s.days ? `${count(s.days, 'day')} in a row` : 'No streak yet'}</h2><p>{s.today ? 'Safe for today.' : 'Catch a bus today to keep the line going.'}{p.shields > 0 && ` ${count(p.shields, 'shield')} in reserve.`}</p>
        <div className="week">{'MTWTFSS'.split('').map((d, i) => { const day = addDays(monday, i); return <span key={i} className={`${days.has(day) ? 'on' : ''} ${day === today ? 'today' : ''} ${day > today ? 'later' : ''}`}><i />{d}</span>; })}</div></section>
      <section><h2>Today</h2><ol className="stations quests">{view.quests.map(q => <li key={q.id} className={q.done ? 'done' : ''}><i /><span className="grow">{q.text}{q.target > 1 && !q.done && <small>{q.progress} of {q.target}</small>}</span><b>{q.done ? 'Done' : `+${q.points}`}</b></li>)}</ol></section>
      <section><div className="top"><h2>{badges.filter(b => b.got).length} of {badges.length} badges</h2><button className="pill" onClick={() => setAll(!all)}>{all ? 'Fewer' : 'All'}</button></div><Badges list={all ? badges : badges.filter(b => b.got).slice(0, 8)} /></section>
      <section><h2>Reminders and sound</h2>{signedIn && server.reminders.map(r => <label key={r.id} className="switch"><span className="grow"><b>{hhmm(r.minute)}, {r.line ? `line ${r.line}` : 'any line'}</b><small>{r.stop.name}</small></span><input type="checkbox" role="switch" checked={r.enabled} onChange={e => flip(r, e.target.checked)} /><i /></label>)}
        <label className="switch"><span className="grow"><b>Sound</b></span><input type="checkbox" role="switch" checked={!save.muted} onChange={e => update({ muted: !e.target.checked })} /><i /></label>
        {signedIn && <div className="starts"><button className="pill" onClick={() => setSheet({ kind: 'reminder' })}>Add a reminder</button><button className="pill" onClick={signOut}>Sign out</button></div>}</section>
    </main>
  );
}
