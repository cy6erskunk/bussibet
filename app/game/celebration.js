'use client';
// The pay-off: a stamped ticket, the points counting up, the mystery ticket to scratch, quests, level and badges.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Core from '../../lib/core.js';
import { badgeById } from '../../lib/badges.js';
import { play } from '../../lib/fx.js';
import { useGame } from './store.js';
import { Bar, Counter, Icon, Line, clock, count, minutes, share } from './ui.js';
import { WeekDots } from './me.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Celebration({ party }) {
  const { setParty, view, say } = useGame();
  const { bet, rewards, badges, before, player } = party, ref = useRef(null);
  const ticket = rewards.find(r => r.kind === 'ticket'), rest = rewards.filter(r => r.kind !== 'ticket');
  const [scratched, setScratched] = useState(!ticket), [stamped, setStamped] = useState(!bet);
  const total = (bet?.won || 0) + rest.reduce((n, r) => n + r.points, 0) + (ticket && scratched ? ticket.points : 0);
  const was = before && Core.level(before.points), is = player && Core.level(player.points), up = is && is.number > was.number;
  const newDay = player && player.dayStreak !== before.dayStreak || player && player.lastDay !== before.lastDay;
  const close = () => setParty(null), reveal = () => { setScratched(true); play('reward'); };

  useEffect(() => {
    const d = ref.current; d.showModal();
    if (!bet) { play('badge'); return () => d.close(); }
    const a = setTimeout(() => { setStamped(true); play('stamp'); }, calm() ? 0 : 550), b = setTimeout(() => play('win'), 800);
    return () => { clearTimeout(a); clearTimeout(b); d.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = bet && [
    [`Called ${minutes(bet.lead)} ahead`, bet.points],
    before.streak > 0 && [`${count(before.streak + 1, 'catch', 'catches')} in a row, × ${Core.streakMultiplier(before.streak).toFixed(1)}`, Core.payout(bet.points, before.streak) - bet.points],
    bet.double && ['🃏 Daily double, × 2', Core.payout(bet.points, before.streak)],
    bet.sprint && ['🏃 Photo finish', Core.SPRINT_BONUS],
    ...rest.map(r => [`${r.icon} ${r.kind === 'quest' ? 'Quest: ' : ''}${r.text}`, r.points]),
    ticket && scratched && ['🎫 Mystery ticket', ticket.points],
  ].filter(Boolean);

  return (
    <dialog ref={ref} className="party" aria-label={bet ? 'You caught it' : 'New badges'} onCancel={e => { e.preventDefault(); close(); }}>
      <Confetti go={stamped} />
      <div className="party-body">
        {bet && <>
          <div className="ticket party-ticket">
            <div className="top"><Line big>{bet.line}</Line><span className="grow"><b>{bet.stop.name}</b><small>{bet.headsign}, {clock(bet.scheduled)}</small></span></div>
            <div className="perf" />
            <p className="points" aria-live="polite">+<Counter value={stamped ? total : 0} from={0} /></p>
            <ul className="lines">{lines.map(([k, v], i) => <li key={k} style={{ animationDelay: `${.7 + i * .12}s` }}><span className="grow">{k}</span><b>+{v}</b></li>)}</ul>
            {stamped && <span className="stamp" aria-hidden="true">{bet.sprint ? 'JUST IN TIME' : 'CAUGHT'}</span>}
          </div>
          {ticket && <Scratch points={ticket.points} done={scratched} onDone={reveal} />}
          {newDay && <div className="party-card"><b>🔥 {player.dayStreak}-day streak</b>{player.shields > before.shields && <small>You earned a streak shield 🛡️</small>}
            {player.shields < before.shields && <small>A shield covered the day you missed 🛡️</small>}<WeekDots bets={[...view.bets, bet]} player={player} /></div>}
          <div className="party-card">{up ? <b className="level-up">Level {is.number}: {is.title}!</b> : <b>Level {is.number}, {is.title}</b>}<Bar value={is.progress} />{is.next && <small>{is.next - player.points} points to go</small>}</div>
        </>}
        {!bet && <h2 className="center">{badges.length > 1 ? 'New badges!' : 'New badge!'}</h2>}
        {badges.length > 0 && <div className="badges won">{badges.map(badgeById).filter(Boolean).map((b, i) => <div key={b.id} className="badge got" style={{ animationDelay: `${(bet ? 1.4 : .2) + i * .15}s` }}><span className="medal" aria-hidden="true">{b.icon}</span><b>{b.name}</b><small>{b.text}</small></div>)}</div>}
      </div>
      <div className="party-foot">
        {bet && <button onClick={() => share({ title: 'BussiBet', url: location.origin, text: `Called line ${bet.line} ${minutes(bet.lead)} ahead and caught it${player.dayStreak > 1 ? `. ${player.dayStreak}-day streak 🔥` : ''}. Beat that.` }, say)}><Icon name="share" size={18} />Brag</button>}
        <button className="primary grow" autoFocus onClick={scratched ? close : reveal}>{scratched ? 'Next bus' : 'Reveal the ticket'}</button></div>
    </dialog>
  );
}

// Rub the foil off, or just tap or press Enter.
function Scratch({ points, done, onDone }) {
  const ref = useRef(null), rubbed = useRef(0);
  useEffect(() => {
    if (done) return;
    const c = ref.current, x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, c.width, c.height);
    g.addColorStop(0, '#8d88c4'); g.addColorStop(.5, '#d9d6f5'); g.addColorStop(1, '#7a75b5');
    x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#4a4680'; x.font = '700 30px "Overpass Variable", sans-serif'; x.textAlign = 'center'; x.fillText('Scratch here', c.width / 2, c.height / 2 + 10);
  }, [done]);
  const rub = e => {
    if (done || e.pointerType === 'mouse' && !e.buttons) return;
    const c = ref.current, r = c.getBoundingClientRect(), x = c.getContext('2d');
    x.globalCompositeOperation = 'destination-out'; x.beginPath();
    x.arc((e.clientX - r.left) / r.width * c.width, (e.clientY - r.top) / r.height * c.height, 38, 0, 7); x.fill();
    if (++rubbed.current > 22) onDone();
  };
  return (
    <button className={`scratch ${done ? 'done' : ''}`} onClick={() => { if (!done && rubbed.current < 4 || !done && rubbed.current > 12) onDone(); }} aria-label={done ? `Mystery ticket: ${points} points` : 'Scratch the mystery ticket'}>
      <span className="scratch-prize"><small>Mystery ticket</small><strong>+{points}</strong></span>
      {!done && <canvas ref={ref} width="640" height="150" onPointerDown={rub} onPointerMove={rub} />}
    </button>
  );
}

function Confetti({ go }) {
  const ref = useRef(null), bits = useMemo(() => Array.from({ length: 130 }, (_, i) => ({ a: Math.random() * Math.PI * 2, v: 5 + Math.random() * 11, s: 5 + Math.random() * 6,
    c: ['#ffd23f', '#3ee68a', '#ff5d73', '#6fb7ff', '#fff'][i % 5], r: Math.random() * 6, bus: i % 16 === 0 })), []);
  useEffect(() => {
    if (!go || calm()) return;
    const c = ref.current, x = c.getContext('2d'), k = Math.min(devicePixelRatio, 2);
    c.width = innerWidth * k; c.height = innerHeight * k; x.scale(k, k);
    const p = bits.map(b => ({ ...b, x: innerWidth / 2, y: innerHeight * .32, dx: Math.cos(b.a) * b.v, dy: Math.sin(b.a) * b.v - 6 }));
    let id, n = 0;
    const frame = () => {
      x.clearRect(0, 0, innerWidth, innerHeight);
      for (const b of p) {
        b.dx *= .985; b.dy = b.dy * .985 + .28; b.x += b.dx; b.y += b.dy; b.r += .12;
        x.save(); x.translate(b.x, b.y); x.rotate(b.bus ? Math.sin(b.r) * .4 : b.r);
        if (b.bus) { x.font = '24px serif'; x.fillText('🚌', -12, 8); } else { x.fillStyle = b.c; x.fillRect(-b.s / 2, -b.s / 2, b.s, b.s * .6 * Math.abs(Math.cos(b.r)) + 1); }
        x.restore();
      }
      if (++n < 190) id = requestAnimationFrame(frame); else x.clearRect(0, 0, innerWidth, innerHeight);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [go, bits]);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}
