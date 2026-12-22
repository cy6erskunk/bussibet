'use client';
// Buses you have called: the race to the stop, check-in, and history.
import * as Core from '../../lib/core.js';
import { isOpen, useGame, useNow } from './store.js';
import { Act, Line, clock, dayPrefix, metres, span } from './ui.js';
import { Scene } from './scene.js';

export default function Rides() {
  const { view, setTab } = useGame();
  const open = view.bets.filter(isOpen).sort((a, b) => a.expected - b.expected);
  const done = view.bets.filter(b => !isOpen(b)).sort((a, b) => b.settled - a.settled).slice(0, 30);
  return (
    <>
      {open.map((b, i) => <Ride key={b.id} bet={b} first={i === 0} />)}
      {!open.length && <div className="empty"><Scene line="?" bus={0.45} you={null} now={Date.now() / 1000} /><h2>No bus called yet</h2>
        <p>Pick a stop, call a bus, and race it there.</p><button className="primary" onClick={() => setTab('play')}>Find a bus</button></div>}
      {done.length > 0 && <section><h2>History</h2><ul className="history">{done.map(b => <Past key={b.id} b={b} />)}</ul></section>}
    </>
  );
}

const paceOf = (dist, left) => {
  if (left <= 0) return ['🚨', 'Run!', 'bad'];
  const speed = dist * 1.3 / Math.max(left, 1);
  return speed < 1 ? ['😌', 'Stroll, you have time', 'go'] : speed < 1.7 ? ['🚶', 'Walk briskly', 'go'] : speed < 3.5 ? ['🏃', 'Jog!', 'hot'] : ['😱', 'Needs a miracle', 'bad'];
};

function Ride({ bet: b }) {
  const { pos, demo, fake, setFake, checkIn, undoBet, say, view } = useGame();
  const t = useNow(1000), w = Core.windowOf(b), left = b.expected - t, late = Math.round((b.expected - b.scheduled) / 60);
  const dist = demo ? (fake ? 0 : null) : pos ? Core.distance(pos, b.stop) : null, there = dist != null && dist <= Core.RADIUS;
  const isBus = Math.max(0, Math.min(1, 1 - left / 900)), you = dist == null ? null : there ? 1 : Math.max(0, 1 - dist / 1500) * 0.95;
  const waiting = t < w.opens, pays = Core.payout(b.points, view.player.streak, b.double), sprint = left <= 60 && left >= 0;
  const [icon, text, tone] = there ? ['✅', 'You are at the stop', 'go'] : dist == null ? ['📍', demo ? 'Get to the stop, or pretend' : 'Check in once you reach the stop', ''] : paceOf(dist, left);
  return (
    <article className={`ride ${sprint && !waiting ? 'urgent' : ''}`}>
      <Scene line={b.line} bus={isBus} you={you} avatar={view.profile?.avatar || '🦊'} now={t} moving={isBus < 1} />
      <div className="led ride-led"><span className="led-text led-line">{b.line}</span><span className="led-text big-count" role="timer">{left > 0 ? span(left) : 'AT STOP'}</span></div>
      <div className="ticket flat">
        <div className="top"><span className="grow"><b>{b.stop.name}</b><small>{b.headsign}, {dayPrefix(b.scheduled, t)}{clock(b.scheduled)}{late ? <em className={late > 0 ? 'late' : 'live'}> {late > 0 ? '+' : ''}{late} min</em> : null}</small></span>
          <span className="stake"><b>+{pays}</b>{b.double && <small>🃏 double</small>}</span></div>
        <p className={`pace ${tone}`}><span aria-hidden="true">{icon}</span> {text}{dist != null && !there && <b>, {metres(dist)} to go</b>}</p>
        {!waiting && sprint && <p className="sprint">Photo finish zone: check in now for +{Core.SPRINT_BONUS}</p>}
        <Act className={`go wide huge ${there && !waiting ? 'pulse' : ''}`} run={() => checkIn(b)} onError={e => say(e.message)} disabled={waiting}>{waiting ? `Check-in opens in ${span(w.opens - t)}` : 'Check in'}</Act>
        {demo && <label className="fake"><input type="checkbox" checked={fake} onChange={e => setFake(e.target.checked)} /> Pretend I&apos;m at the stop</label>}
        {t - b.placed < 60 && <Act className="text undo" run={() => undoBet(b)} onError={e => say(e.message)}>Undo this call ({60 - (t - b.placed)} s)</Act>}
      </div>
    </article>
  );
}

const Past = ({ b }) => (
  <li className={b.status}><Line>{b.line}</Line><span className="grow">{b.stop.name}<small>{new Date(b.scheduled * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, {clock(b.scheduled)}</small></span>
    <b>{b.status === 'won' ? <>{b.sprint && '🏃 '}{b.double && '🃏 '}+{b.won}</> : b.status === 'lost' ? b.won ? `🃏 ${b.won}` : 'Missed' : 'Cancelled'}</b></li>
);
