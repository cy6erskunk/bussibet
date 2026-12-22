'use client';
// The player: level, streak, badges, reminders and settings.
import { useEffect, useState } from 'react';
import { AVATARS } from '../../lib/avatars.js';
import * as Core from '../../lib/core.js';
import { api } from '../../lib/client-api.js';
import { badgeList } from '../../lib/badges.js';
import { addDays, dayOf, weekOf } from '../../lib/calendar.js';
import { disablePush, enablePush, isInstalled, isIos } from '../../lib/notify.js';
import { play } from '../../lib/fx.js';
import { now, useGame, useNow } from './store.js';
import { Act, Bar, Icon, Line, Segments, Sheet, SignIn, Toggle, count } from './ui.js';

export const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function Me() {
  const { view, demo, server, setSheet, setCity } = useGame();
  const p = view.player, l = Core.level(p.points), played = p.wins + p.losses;
  return (
    <>
      <section className="profile">
        <button className="avatar huge" onClick={() => setSheet({ kind: 'profile' })} disabled={server.state !== 'in' || demo} aria-label="Change avatar and name">{view.profile?.avatar || '🦊'}</button>
        <h2>{demo ? 'Practice score' : view.profile?.name || 'Guest'}</h2>
        <p>Level {l.number}, {l.title}</p>
        <Bar value={l.progress} /><small>{l.next ? `${l.next - p.points} points to level ${l.number + 1}` : 'Top level. Nothing left to prove.'}</small>
        {!demo && server.state === 'in' && <button className="text" onClick={() => setSheet({ kind: 'profile' })}>Change name or avatar</button>}
      </section>
      {demo && <p className="card">These are your practice results. <button className="text" onClick={() => setCity('foli')}>Switch to real buses</button></p>}
      {server.state === 'out' && !demo && <SignIn title="Keep what you earn">Sign in to save points, streaks and badges, and to play others.</SignIn>}
      <div className="tiles">{[['Caught', p.wins], ['Hit rate', played ? `${Math.round(p.wins / played * 100)}%` : '–'], ['Best run', p.best], ['Stops', view.stats?.stops ?? 0]].map(([k, v]) => <div key={k}><strong>{v}</strong><small>{k}</small></div>)}</div>
      <Streak />
      {server.state === 'in' && <Reminders />}
      <Badges />
      <Settings />
      <Rules />
    </>
  );
}

// Which days of this week had a catch. The bets on screen always cover the current week's worth.
export function WeekDots({ bets, player }) {
  const today = dayOf(now()), monday = weekOf(now()).day;
  const days = new Set(bets.filter(b => b.status === 'won').map(b => dayOf(b.settled)));
  if (player.lastDay) days.add(player.lastDay);
  return <div className="week">{WEEKDAYS.map((d, i) => { const day = addDays(monday, i), hit = days.has(day); return (
    <span key={i} className={`${hit ? 'hit' : ''} ${day === today ? 'today' : ''}`}><i aria-hidden="true">{hit ? '🔥' : ''}</i>{d}<span className="sr">{DAY_NAMES[i]}{hit ? ', caught' : ''}</span></span>); })}</div>;
}
function Streak() {
  const { view } = useGame(), t = useNow(60000), s = Core.dayStreak(view.player, t);
  return (
    <section className="card streak-card">
      <div className="top"><span className={`flame ${s.today ? 'lit' : ''}`} aria-hidden="true">🔥</span><span className="grow"><b>{s.days ? `${s.days}-day streak` : 'No streak yet'}</b>
        <small>{s.today ? 'Safe for today. See you tomorrow.' : s.days ? 'Catch a bus today to keep it going.' : 'Catch a bus today to light the flame.'}</small></span>
        <span className="shields" role="img" aria-label={count(view.player.shields, 'shield')}>{Array.from({ length: Core.MAX_SHIELDS }, (_, i) => <span key={i} className={i < view.player.shields ? '' : 'none'}>🛡️</span>)}</span></div>
      <WeekDots bets={view.bets} player={view.player} />
      <p className="muted">Every 7 days in a row earns a shield. A shield covers one day without a catch.{view.player.bestDays > 1 && ` Your record is ${view.player.bestDays} days.`}</p>
    </section>
  );
}

function Badges() {
  const { view } = useGame(), [all, setAll] = useState(false);
  if (!view.stats) return null;
  const list = badgeList(view.stats, view.earned), got = list.filter(b => b.got), groups = [...new Set(list.map(b => b.group))];
  const close = list.filter(b => !b.got).sort((a, b) => b.value / b.target - a.value / a.target);
  return (
    <section><div className="top"><h2>Badges</h2><small>{got.length} of {list.length}</small></div>
      {all ? groups.map(g => <div key={g}><h3>{g}</h3><BadgeGrid list={list.filter(b => b.group === g)} /></div>)
        : <>{got.length > 0 && <BadgeGrid list={got} />}<h3>Within reach</h3><BadgeGrid list={close.slice(0, 3)} /></>}
      <button onClick={() => setAll(!all)}>{all ? 'Show fewer' : `See all ${list.length}`}</button>
    </section>
  );
}
const BadgeGrid = ({ list }) => <div className="badges">{list.map(b => (
  <div key={b.id} className={`badge ${b.got ? 'got' : ''}`}><span className="medal" aria-hidden="true">{b.icon}</span><b>{b.name}</b><small>{b.text}</small>
    {!b.got && b.target > 1 && b.stat !== 'longest' && <><Bar value={b.value / b.target} /><small>{b.value} / {b.target}</small></>}{b.got && <span className="sr">Earned</span>}</div>))}</div>;

const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const daysText = d => ({ 31: 'Weekdays', 96: 'Weekends', 127: 'Every day' })[d] || DAY_NAMES.filter((_, i) => d >> i & 1).map(n => n.slice(0, 3)).join(', ');

function Reminders() {
  const { server, setServer, setSheet, say } = useGame();
  const call = (id, opts) => api(`/api/reminders/${id}`, opts).then(r => setServer(s => ({ ...s, reminders: r.reminders })), e => say(e.message));
  return (
    <section className="card">
      <div className="top"><h2>Reminders</h2><button onClick={() => setSheet({ kind: 'reminder' })}><Icon name="plus" size={18} />Add</button></div>
      <PushSwitch />
      {!server.reminders.length && <p className="muted">Take the same bus most days? Get a nudge in time to call it for good points.</p>}
      {server.reminders.map(r => (
        <div key={r.id} className="reminder"><Toggle on={r.enabled} onChange={enabled => call(r.id, { method: 'PATCH', body: { enabled } })}
          label={<><b className="time">{hhmm(r.minute)}</b> {r.line && <Line>{r.line}</Line>} {r.stop.name}</>} note={daysText(r.days)} />
          <button className="round small" aria-label={`Delete the ${hhmm(r.minute)} reminder`} onClick={() => call(r.id, { method: 'DELETE' })}><Icon name="trash" size={18} /></button></div>))}
    </section>
  );
}
export function PushSwitch() {
  const { push, setPush, say } = useGame(), [busy, setBusy] = useState(false);
  const flip = async on => {
    setBusy(true);
    try {
      if (on) { await enablePush(); setPush('on'); await api('/api/push/test', { method: 'POST' }); } else { await disablePush(); setPush('off'); }
    } catch (e) { say(e.message); } finally { setBusy(false); }
  };
  const note = push === 'blocked' ? 'Blocked in your browser settings for this site.'
    : push === 'unsupported' ? isIos() && !isInstalled() ? 'On iPhone, add BussiBet to your Home Screen first.' : 'This browser cannot show them.'
      : push === 'on' ? 'On for this device.' : 'So reminders reach you when the app is closed.';
  return <Toggle on={push === 'on'} disabled={busy || ['blocked', 'unsupported'].includes(push)} onChange={flip} label="Notifications" note={note} />;
}

export function ReminderSheet({ stop, city, lines = [] }) {
  const { view, setSheet, setServer, say, push } = useGame();
  const favs = view.favorites, [pick, setPick] = useState(stop ? { stop, city } : favs[0]);
  const [line, setLine] = useState(''), [time, setTime] = useState('07:30'), [days, setDays] = useState(31);
  const save = async () => {
    const [h, m] = time.split(':').map(Number);
    const s = pick.stop;
    const { reminders } = await api('/api/reminders', { method: 'POST', body: { city: pick.city, stop: { id: s.id, name: s.name, code: s.code || '', lat: s.lat, lon: s.lon }, line: line.trim() || null, days, minute: h * 60 + m } });
    setServer(x => ({ ...x, reminders })); setSheet(null); play('reward');
    say(push === 'on' ? 'Reminder set.' : 'Reminder set. Turn on notifications under Me to get it when the app is closed.');
  };
  return (
    <Sheet title="Remind me" onClose={() => setSheet(null)}>
      {!pick ? <p>Star a stop first, then come back to set a reminder for it.</p> : <>
        {stop ? <p>at <b>{stop.name}</b></p> : <label className="field">Stop<select value={favs.indexOf(pick)} onChange={e => setPick(favs[e.target.value])}>{favs.map((f, i) => <option key={i} value={i}>{f.stop.name}</option>)}</select></label>}
        <label className="field">Time<input type="time" value={time} onChange={e => setTime(e.target.value)} required /></label>
        <p className="muted">Earlier is better: an hour ahead pays {Core.basePoints(3600)} points, five minutes only {Core.basePoints(300)}.</p>
        <div className="field">Days<div className="days">{WEEKDAYS.map((d, i) => <button key={i} type="button" aria-pressed={!!(days >> i & 1)} aria-label={DAY_NAMES[i]} onClick={() => setDays(days ^ 1 << i)}>{d}</button>)}</div></div>
        <label className="field">Line (optional){lines.length ? <select value={line} onChange={e => setLine(e.target.value)}><option value="">Any line</option>{lines.map(l => <option key={l}>{l}</option>)}</select>
          : <input value={line} onChange={e => setLine(e.target.value)} maxLength={12} placeholder="Any line" />}</label>
        {push !== 'on' && <PushSwitch />}
        <Act className="primary wide huge" run={save} onError={e => say(e.message)} disabled={!days || !time}>Set reminder</Act></>}
    </Sheet>
  );
}

export function ProfileSheet() {
  const { server, setServer, setSheet, say } = useGame();
  const [nick, setNick] = useState(server.profile?.name || ''), [avatar, setAvatar] = useState(server.profile?.avatar);
  const save = async () => { const { profile } = await api('/api/profile', { method: 'PATCH', body: { nick, avatar: AVATARS.includes(avatar) ? avatar : undefined } }); setServer(s => ({ ...s, profile })); setSheet(null); };
  return (
    <Sheet title="How others see you" onClose={() => setSheet(null)}>
      <label className="field">Name<input value={nick} onChange={e => setNick(e.target.value)} maxLength={20} autoComplete="nickname" /></label>
      <div className="avatars" role="group" aria-label="Avatar">{AVATARS.map(a => <button key={a} aria-pressed={a === avatar} onClick={() => setAvatar(a)}>{a}</button>)}</div>
      <Act className="primary wide huge" run={save} onError={e => say(e.message)}>Save</Act>
    </Sheet>
  );
}

function Settings() {
  const { save, update, server, setServer, signOut, say, installer, install } = useGame();
  const prefs = server.profile?.prefs || {}, [ios, setIos] = useState(false);
  useEffect(() => setIos(isIos() && !isInstalled()), []);
  const pref = (k, on) => api('/api/profile', { method: 'PATCH', body: { prefs: { [k]: on } } }).then(r => setServer(s => ({ ...s, profile: r.profile })), e => say(e.message));
  return (
    <section className="card">
      <h2>Settings</h2>
      <Toggle on={!save.muted} onChange={on => { update({ muted: !on }); if (on) setTimeout(() => play('reward'), 50); }} label="Sound" />
      {server.state === 'in' && <>
        <Toggle on={prefs.rides !== false} onChange={on => pref('rides', on)} label="Time to set off" note="When it is time to walk to a bus you called" />
        <Toggle on={prefs.nudges !== false} onChange={on => pref('nudges', on)} label="Streak rescue" note="At most one a day, never at night" />
        <Toggle on={prefs.rivals !== false} onChange={on => pref('rivals', on)} label="Duels and races" note="Final hours and results" /></>}
      {installer && <button className="wide" onClick={install}>Install the app</button>}
      {ios && <p className="muted">To install: tap Share, then Add to Home Screen. Notifications work from there.</p>}
      {server.state === 'in' && <button className="text" onClick={signOut}>Sign out</button>}
    </section>
  );
}

const Rules = () => (
  <details className="card"><summary>How scoring works</summary><ul className="rules">
    <li><b>Call early.</b> 5 minutes ahead pays {Core.basePoints(300)}, an hour {Core.basePoints(3600)}, a day {Core.basePoints(86400)}.</li>
    <li><b>Keep catching.</b> Each catch in a row adds 10%, up to double. A miss resets it.</li>
    <li><b>Cut it fine.</b> Check in during the last minute for +{Core.SPRINT_BONUS}.</li>
    <li><b>Double, once a day.</b> Twice the points, but a miss costs the points you called.</li>
    <li><b>Beat the others.</b> If someone else called the same bus, the first to check in gets +10.</li>
    <li><b>Quests and tickets</b> add to your own total. Weekly boards, duels, races and crews count buses only.</li></ul></details>
);
