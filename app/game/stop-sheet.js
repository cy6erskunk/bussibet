'use client';
// One stop: its departure board, and calling a bus from it.
import { useEffect, useState } from 'react';
import * as Core from '../../lib/core.js';
import { Providers } from '../../lib/providers.js';
import { api } from '../../lib/client-api.js';
import { depOf, now, useGame, useNow } from './store.js';
import { Act, Icon, Line, Sheet, SignIn, Star, clock, count, dayPrefix, minutes } from './ui.js';

export default function StopSheet({ stop }) {
  const { city, demo, view, server, setSheet, starred, toggleFavorite, say } = useGame();
  const [deps, setDeps] = useState(null), [error, setError] = useState(''), [from, setFrom] = useState(null), [line, setLine] = useState(null);
  const [crowd, setCrowd] = useState({}), [called, setCalled] = useState(null), [all, setAll] = useState(false);
  const t = useNow(5000), close = () => setSheet(null), fav = starred(city, stop);

  useEffect(() => {
    let gone = false;
    const get = () => Providers[city].departures(stop, from && Math.max(from, now())).then(d => { if (!gone) { setDeps(d); setError(''); } }, e => { if (!gone) setError(e.message); });
    get();
    if (server.state === 'in' && !demo) api(`/api/crowd?city=${city}&stop=${encodeURIComponent(stop.id)}`).then(r => { if (!gone) setCrowd(r.crowd); }, () => {});
    const i = setInterval(() => { if (!document.hidden) get(); }, 30000);
    return () => { gone = true; clearInterval(i); };
  }, [city, stop.id, from]); // eslint-disable-line react-hooks/exhaustive-deps

  if (called) return <CallSheet dep={called} stop={stop} crowd={crowd[called.id] || 0} onBack={() => setCalled(null)} />;
  const upcoming = (deps || []).filter(d => !d.cancelled && Math.max(d.expected, d.scheduled) > t);
  const lines = [...new Set(upcoming.map(d => d.line))].sort((a, b) => a.localeCompare(b, 'fi', { numeric: true }));
  const matching = upcoming.filter(d => !line || d.line === line), shown = all ? matching : matching.slice(0, 12);
  return (
    <Sheet title={stop.name} onClose={close} head={<div className="grow"><h2>{stop.name}</h2><small>{stop.code}</small></div>}>
      <div className="actions">
        {!demo && <Act run={() => toggleFavorite(city, stop)} onError={e => say(e.message)} aria-pressed={fav}><Star on={fav} size={20} />{fav ? 'Starred' : 'Star stop'}</Act>}
        {!demo && server.state === 'in' && <button onClick={() => setSheet({ kind: 'reminder', stop, city, lines })}><Icon name="bell" size={20} />Remind me</button>}
      </div>
      {!demo && server.state === 'out' && <SignIn title="Sign in to call real buses">Your points, streaks and rivals are kept with your account. Or pick Practice as the city to try it first.</SignIn>}
      {!demo && ['off', 'error'].includes(server.state) && <p className="card">Saving scores is unavailable right now, so only Practice mode works.</p>}
      {lines.length > 2 && <div className="chips" role="group" aria-label="Show one line">{lines.map(l => <button key={l} aria-pressed={l === line} onClick={() => setLine(l === line ? null : l)}>{l}</button>)}</div>}
      {error && <p className="card error" role="alert">{error}</p>}
      <div className="led board">
        {!deps && !error && <p className="led-text blink">Loading buses</p>}
        {deps && !shown.length && <p className="led-text">No buses coming up</p>}
        {shown.map(d => {
          const lead = d.scheduled - t, pts = Core.basePoints(lead), mine = view.bets.some(b => depOf(b) === d.id && b.status !== 'void');
          const late = Math.round((d.expected - d.scheduled) / 60);
          return (
            <div key={d.id} className="dep">
              <span className="led-text led-line">{d.line}</span>
              <span className="grow dep-to"><span lang="fi">{d.headsign}</span><small>{dayPrefix(d.scheduled, t)}{clock(d.scheduled)}{late ? <em className={late > 0 ? 'late' : 'live'}> {late > 0 ? '+' : ''}{late}</em> : null}{d.live && <em className="live"> live</em>}
                {crowd[d.id] ? <em className="rivals"> <Icon name="crowd" size={13} />{count(crowd[d.id], 'rival')}</em> : null}</small></span>
              <span className="led-text">{minutes(d.expected - t)}</span>
              <button className="call" disabled={!pts || mine} onClick={() => setCalled(d)} aria-label={mine ? `Line ${d.line} already called` : pts ? `Call line ${d.line} at ${clock(d.scheduled)} for ${pts} points` : `Line ${d.line} is closed`}>
                {mine ? '✓' : pts ? `+${Core.payout(pts, view.player.streak)}` : '–'}</button>
            </div>);
        })}
      </div>
      {matching.length > shown.length && <button className="wide" onClick={() => setAll(true)}>Show {matching.length - shown.length} more</button>}
      {city === 'hsl' && <form className="search later" onSubmit={e => {
        e.preventDefault(); const at = new Date(e.target.from.value).getTime() / 1000;
        if (!at) return say('Pick a date and time first.');
        if (Math.floor(at) !== from) { setDeps(null); setFrom(Math.floor(at)); }
      }}><input type="datetime-local" name="from" aria-label="Show buses from" /><button>Later buses</button></form>}
    </Sheet>
  );
}

function CallSheet({ dep, stop, crowd, onBack }) {
  const { view, pos, demo, server, city, placeBet, setSheet, setTab, say } = useGame();
  const [double, setDouble] = useState(false), t = useNow(1000);
  const lead = dep.scheduled - t, base = Core.basePoints(lead), { streak } = view.player, usual = Core.payout(base, streak);
  const pays = double ? usual * 2 : usual, walk = pos && !demo ? Core.walkTime(Core.distance(pos, stop)) : null;
  const tight = walk != null && walk > dep.expected - t;
  const call = async () => {
    const bet = await placeBet(dep, stop, double);
    setSheet(null); setTab('rides');
    say(`Called it! Line ${bet.line} at ${clock(bet.scheduled)}. Be there.`, 'good');
  };
  return (
    <Sheet title={`Call line ${dep.line}`} onClose={onBack} className="call-sheet">
      <div className="ticket">
        <div className="top"><Line big>{dep.line}</Line><span className="grow"><b>{dep.headsign}</b><small>from {stop.name}</small></span></div>
        <div className="ticket-row"><span><small>Leaves</small><b>{dayPrefix(dep.scheduled, t)}{clock(dep.scheduled)}</b></span><span><small>In</small><b>{minutes(dep.expected - t)}</b></span>
          <span><small>Walk</small><b className={tight ? 'bad' : ''}>{walk == null ? '?' : walk > 5400 ? 'far' : `${Math.max(1, Math.round(walk / 60))} min`}</b></span></div>
        <div className="perf" />
        <div className="payout"><span className="grow"><small>Pays</small><strong key={pays}>+{pays}</strong></span>
          <small className="sum">{base} for calling {minutes(lead)} ahead{streak > 0 && <><br />× {Core.streakMultiplier(streak).toFixed(1)} catch streak</>}{double && <><br />× 2 daily double</>}</small></div>
      </div>
      <button className={`double ${double ? 'on' : ''}`} aria-pressed={double} disabled={view.doubleUsed} onClick={() => setDouble(!double)}>
        <span aria-hidden="true">🃏</span><span className="grow"><b>Daily double</b><small>{view.doubleUsed ? 'Used today. A new one comes at midnight.' : `Win ${usual * 2} instead of ${usual}, or lose up to ${base} if you miss it.`}</small></span><i /></button>
      {crowd > 0 && <p className="note"><Icon name="crowd" size={18} /> {count(crowd, 'other player has', 'other players have')} called this bus. First to check in gets +10.</p>}
      {tight && <p className="note bad">That is a longer walk than you have time for. Fancy a run?</p>}
      {!demo && server.state === 'out' ? <SignIn title="Sign in to call this bus">It takes a few seconds with Google or an email code.</SignIn>
        : <Act className="primary wide huge" run={call} onError={e => say(e.message)} disabled={!base || !demo && server.state !== 'in'}>{base ? 'Call it' : 'Too late for this one'}</Act>}
      <p className="muted center">Check in within {Core.RADIUS} m of the stop, from 10 minutes before it comes.</p>
    </Sheet>
  );
}
