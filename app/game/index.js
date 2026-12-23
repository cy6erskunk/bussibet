'use client';
// The game screen: header, the four tabs, and whatever is on top of them.
import { useEffect, useState } from 'react';
import * as Core from '../../lib/core.js';
import { GameProvider, useGame, useNow } from './store.js';
import { Bar, Counter, Icon } from './ui.js';
import Play from './play.js';
import Rides from './rides.js';
import Compete, { JoinSheet, ManageSheet, NewSheet } from './compete.js';
import Me, { ProfileSheet, ReminderSheet } from './me.js';
import StopSheet from './stop-sheet.js';
import Celebration from './celebration.js';

export default function Game({ serverKey }) {
  // What to show depends on this browser's saved game, so it starts after the page has loaded.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return <div className="splash"><h1>BussiBet</h1><p className="led led-text">Next stop: you</p></div>;
  return <GameProvider serverKey={serverKey}><Shell serverKey={serverKey} /></GameProvider>;
}

const TABS = [['play', 'Play'], ['rides', 'Rides'], ['compete', 'Rivals'], ['me', 'Me']];
const SHEETS = { stop: StopSheet, reminder: ReminderSheet, profile: ProfileSheet, new: NewSheet, join: JoinSheet, manage: ManageSheet };

function Shell({ serverKey }) {
  const { tab, setTab, sheet, party, openBets } = useGame();
  useEffect(() => { scrollTo(0, 0); }, [tab]);
  const Panel = sheet && SHEETS[sheet.kind], { kind, ...props } = sheet || {};
  return (
    <>
      <Hud />
      <main key={tab} className="screen">
        {tab === 'play' && <Play serverKey={serverKey} />}{tab === 'rides' && <Rides />}{tab === 'compete' && <Compete />}{tab === 'me' && <Me />}
      </main>
      <nav>{TABS.map(([id, text]) => (
        <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}><Icon name={id} />{text}
          {id === 'rides' && openBets > 0 && <em className="dot" aria-label={`${openBets} open`}>{openBets}</em>}</button>))}</nav>
      {Panel && !party && <Panel key={kind + (props.code || props.stop?.id || '')} {...props} />}
      {party && <Celebration party={party} />}
      <Toast />
    </>
  );
}

function Hud() {
  const { view, demo, server, setTab, setCity } = useGame(), t = useNow(30000);
  const p = view.player, l = Core.level(p.points), s = Core.dayStreak(p, t);
  return (
    <header>
      <div className="hud">
        <button className="hud-me" onClick={() => setTab('me')} aria-label={`Level ${l.number}, ${l.title}`}><span className="avatar">{view.profile?.avatar || '🦊'}</span><em>{l.number}</em></button>
        <div className="grow"><h1>BussiBet{demo && <small>practice</small>}</h1><Bar value={l.progress} /></div>
        <button className={`pill ${s.today ? 'lit' : s.atRisk ? 'risk' : ''}`} onClick={() => setTab('me')} aria-label={`${s.days}-day streak${s.atRisk ? ', needs a catch today' : ''}`}><span aria-hidden="true">🔥</span>{s.days}</button>
        <span className="pill pts" aria-label={`${p.points} points`}><Counter value={p.points} /><small>pts</small></span>
      </div>
      {server.state === 'out' && !demo && <p className="signin">Playing as a guest. <a href="/auth/sign-in">Sign in</a> to bet on real buses, or <button className="text" onClick={() => setCity('demo')}>practise first</button>.</p>}
    </header>
  );
}

// Shown above any open panel, which is why it is a popover: those live in the browser's top layer too.
function Toast() {
  const { toast } = useGame(), [shown, setShown] = useState(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const i = setTimeout(() => setShown(null), 4200);
    return () => clearTimeout(i);
  }, [toast]);
  return <div role="status" aria-live="polite">{shown && <div key={shown.id} className={`toast ${shown.tone || ''}`} popover="manual" ref={el => { try { el?.showPopover?.(); } catch {} }}>{shown.text}</div>}</div>;
}
