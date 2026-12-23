'use client';
// Rivals: duels, races and crews, the leaderboards, and what crewmates have caught.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/client-api.js';
import { useGame, useNow } from './store.js';
import { Act, Icon, Line, Segments, Sheet, SignIn, count, minutes, share, span } from './ui.js';

const inviteUrl = c => `${location.origin}/?join=${c.code}`;
const invite = (c, say) => share({ title: 'BussiBet', url: inviteUrl(c),
  text: { duel: 'I challenge you to a bus duel. First to blink walks.', race: `Join my bus race: ${c.name}`, crew: `Join my bus crew: ${c.name}` }[c.mode] }, say);
const unit = (c, n) => c.metric === 'catches' ? count(n, 'catch', 'catches') : `${n} pts`;

export default function Compete() {
  const { server, setServer, setSheet, say } = useGame();
  const [feed, setFeed] = useState([]);
  const refresh = useCallback(() => api('/api/competitions').then(r => { setFeed(r.feed); setServer(s => ({ ...s, competitions: r.competitions })); }, () => {}), [setServer]);
  useEffect(() => {
    if (server.state !== 'in') return;
    refresh();
    const i = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    return () => clearInterval(i);
  }, [server.state, refresh]);

  if (server.state === 'loading') return <p className="muted center blink">Loading rivals…</p>;
  if (server.state !== 'in') return (
    <>
      <div className="versus-art" aria-hidden="true"><span>🦊</span><b>VS</b><span>🐧</span></div>
      {server.state === 'out' ? <SignIn title="Race real people">Duel a friend or a stranger, start a crew for your commute, and climb the weekly board.</SignIn>
        : <p className="card">Rivals are unavailable right now, so only Practice mode works.</p>}
    </>);

  const quick = async () => {
    const r = await api('/api/competitions/quick', { method: 'POST' });
    say(r.matched ? 'Rival found! The duel is on.' : 'You are in the queue. The duel starts when a rival shows up.', 'good');
    await refresh();
  };
  const list = server.competitions;
  return (
    <>
      <section className="arena">
        <Act className="arena-main" run={quick} onError={e => say(e.message)}><span aria-hidden="true">⚔️</span><span className="grow"><b>Quick duel</b><small>3 days against the next player in line</small></span></Act>
        <div className="arena-row">{[['duel', '🤺', 'Duel a friend'], ['race', '🏁', 'New race'], ['crew', '🤝', 'New crew']].map(([mode, icon, text]) =>
          <button key={mode} onClick={() => setSheet({ kind: 'new', mode })}><span aria-hidden="true">{icon}</span>{text}</button>)}</div>
        <button className="text" onClick={() => setSheet({ kind: 'join' })}>Have a code? Join with it</button>
      </section>
      {list.map(c => c.mode === 'duel' ? <Duel key={c.code} c={c} /> : <Table key={c.code} c={c} />)}
      <Leaders />
      {feed.length > 0 && <section><h2>Crew news</h2><ul className="feed">{feed.map((f, i) => (
        <li key={i}><span className="avatar">{f.avatar}</span><span className="grow"><b>{f.me ? 'You' : f.name}</b> caught <Line>{f.line}</Line>{f.sprint && ' in a photo finish'}{f.double && ' on a double'}<small>{ago(f.at)}</small></span><b>+{f.points}</b></li>))}</ul></section>}
    </>
  );
}
const ago = t => { const s = Date.now() / 1000 - t; return s < 90 ? 'just now' : s < 86400 ? `${minutes(s)} ago` : `${count(Math.floor(s / 86400), 'day')} ago`; };

function Head({ c }) {
  const t = useNow(c.ends && c.ends - Date.now() / 1000 < 3600 ? 1000 : 30000);
  const { setSheet } = useGame();
  return (
    <div className="top"><span className="grow"><b>{c.name}</b><small>{c.state === 'over' ? 'Finished' : c.state === 'waiting' ? c.open ? 'Looking for a rival' : 'Waiting for your friend' : c.mode === 'crew' ? `New week in ${span(c.ends - t)}` : <em className={c.ends - t < 10800 ? 'late' : ''}>{span(Math.max(0, c.ends - t))} left</em>}
      {c.state !== 'waiting' && `, by ${c.metric}`}</small></span>
      <button className="round small" aria-label={`Options for ${c.name}`} onClick={() => setSheet({ kind: 'manage', c })}>⋯</button></div>
  );
}

function Duel({ c }) {
  const { say, setSheet } = useGame();
  const me = c.table.find(e => e.me), rival = c.table.find(e => !e.me), total = rival ? Math.max(0, me.score) + Math.max(0, rival.score) : 0;
  const share = total ? Math.max(0.12, Math.min(0.88, Math.max(0, me.score) / total)) : 0.5;
  const verdict = !rival ? null : c.state === 'over' ? me.rank === 1 && rival.rank === 1 ? 'A draw. Settle it?' : me.rank === 1 ? 'You won! 🏆' : `${rival.name} won this one.`
    : me.score === rival.score ? 'Dead level. Next bus decides.' : me.score > rival.score ? `You lead by ${unit(c, me.score - rival.score)}.` : `${unit(c, rival.score - me.score)} behind. One good call away?`;
  return (
    <article className={`card duel ${c.state}`}>
      <Head c={c} />
      <div className="versus"><Fighter e={me} name="You" c={c} /><b className="vs">VS</b>{rival ? <Fighter e={rival} name={rival.name} c={c} /> : <div className="fighter ghost"><span className="avatar big">?</span><b>Rival</b></div>}</div>
      {rival && <div className="tug" role="img" aria-label={`You ${me.score}, ${rival.name} ${rival.score}`}><i style={{ width: `${share * 100}%` }} /></div>}
      {verdict && <p className="center">{verdict}</p>}
      {!rival && !c.open && <button className="primary wide" onClick={() => invite(c, say)}><Icon name="share" size={18} />Send the challenge</button>}
      {c.state === 'over' && <button className="wide" onClick={() => setSheet({ kind: 'new', mode: 'duel' })}>Rematch</button>}
    </article>
  );
}
const Fighter = ({ e, name, c }) => <div className={`fighter ${e.rank === 1 && e.score > 0 ? 'ahead' : ''}`}><span className="avatar big">{e.avatar}</span><b>{name}</b><strong>{c.state === 'waiting' ? '–' : e.score}</strong></div>;

function Table({ c }) {
  const { say } = useGame();
  return (
    <article className={`card ${c.state}`}>
      <Head c={c} />
      {c.champion && <p className="champion">👑 {c.champion.me ? 'You won' : `${c.champion.name} won`} last week with {unit(c, c.champion.score)}</p>}
      <Rows list={c.table.map(e => ({ ...e, points: e.score }))} />
      {c.state !== 'over' && <button className={c.table.length < 2 ? 'primary wide' : 'wide'} onClick={() => invite(c, say)}><Icon name="share" size={18} />{c.table.length < 2 ? 'Invite someone to beat' : 'Invite more'}</button>}
    </article>
  );
}
const Rows = ({ list }) => <ol className="leaders">{list.map((e, i) => (
  <li key={i} className={e.me ? 'me' : ''}><span className="rank">{e.points > 0 && e.rank <= 3 ? ['🥇', '🥈', '🥉'][e.rank - 1] : e.rank}</span><span className="avatar">{e.avatar}</span><span className="grow">{e.me ? 'You' : e.name}</span><b>{e.points}</b></li>))}</ol>;

function Leaders() {
  const { city, demo, server } = useGame();
  const [scope, setScope] = useState('week'), [data, setData] = useState(null), t = useNow(60000), points = server.player.points;
  const where = demo ? 'foli' : city;
  useEffect(() => {
    let gone = false;
    setData(null);
    api(`/api/leaderboard?scope=${scope}&city=${where}`).then(d => { if (!gone) setData(d); }, () => { if (!gone) setData({ top: [], failed: true }); });
    return () => { gone = true; };
  }, [scope, where, points]);
  const top = data?.top || [], podium = top.length >= 3 && top.slice(0, 3), me = data?.me;
  const above = me && [...top].reverse().find(e => e.points > me.points);
  return (
    <section className="card">
      <div className="top"><h2>Leaderboard</h2>{data?.ends && <small>resets in {span(data.ends - t)}</small>}</div>
      <Segments label="Which leaderboard" value={scope} onChange={setScope} options={[['week', 'This week'], ['city', where === 'hsl' ? 'Helsinki' : 'Turku'], ['all', 'All time']]} />
      {!data && <p className="muted center blink">Loading…</p>}
      {data && !top.length && <p className="muted center">{data.failed ? 'Could not load the leaderboard.' : 'Nobody has caught a bus yet. The top spot is yours for one catch.'}</p>}
      {podium && <div className="podium">{[1, 0, 2].map(i => { const e = podium[i]; return (
        <div key={i} className={`step s${i + 1} ${e.me ? 'me' : ''}`}><span className="avatar big">{e.avatar}</span><b>{e.me ? 'You' : e.name}</b><span className="block"><strong>{e.rank}</strong>{e.points}</span></div>); })}</div>}
      <Rows list={podium ? top.slice(3) : top} />
      {me && !top.some(e => e.me) && <Rows list={[me]} />}
      {above && <p className="center chase">{above.points - me.points + 1} points to pass {above.name}</p>}
      {data?.champions?.length > 0 && <p className="champion">👑 Last week: {data.champions.map(e => `${e.avatar} ${e.me ? 'You' : e.name}`).join(', ')}</p>}
    </section>
  );
}

// --- Sheets ---
const KINDS = {
  duel: { title: 'Challenge a friend', text: 'Two players, one winner. The clock starts when they accept.', cta: 'Create the challenge' },
  race: { title: 'New race', text: 'Up to 20 players. It starts right away, and people can join until the end.', cta: 'Start the race' },
  crew: { title: 'New crew', text: 'For your commute, class or office. A fresh table every Monday, and a champion each week.', cta: 'Found the crew' },
};
export function NewSheet({ mode }) {
  const { setSheet, load, say } = useGame();
  const [name, setName] = useState(''), [metric, setMetric] = useState('points'), [hours, setHours] = useState(72), k = KINDS[mode];
  const create = async () => {
    const { code } = await api('/api/competitions', { method: 'POST', body: { mode, name, metric, hours } });
    await load(); setSheet(null);
    invite({ code, mode, name: name.trim() || k.title }, say);
  };
  return (
    <Sheet title={k.title} onClose={() => setSheet(null)}>
      <p>{k.text}</p>
      <label className="field">Name<input value={name} onChange={e => setName(e.target.value)} maxLength={24} placeholder={{ duel: 'Duel', race: 'Bus race', crew: 'My crew' }[mode]} /></label>
      <div className="field">Count<Segments label="What counts" value={metric} onChange={setMetric} options={[['points', 'Points'], ['catches', 'Buses caught']]} /></div>
      {mode !== 'crew' && <div className="field">Length<Segments label="Length" value={hours} onChange={setHours} options={[[24, '1 day'], [72, '3 days'], [168, '1 week']]} /></div>}
      <Act className="primary wide huge" run={create} onError={e => say(e.message)}>{k.cta}</Act>
    </Sheet>
  );
}

export function JoinSheet({ code: given }) {
  const { server, setSheet, load, say, setTab } = useGame();
  const [code, setCode] = useState(given || ''), [c, setC] = useState(null), [error, setError] = useState('');
  const signedIn = server.state === 'in';
  const forget = () => localStorage.removeItem('join');
  const look = useCallback(async x => { setError(''); try { setC(await api(`/api/competitions/${encodeURIComponent(x.trim())}`)); } catch (e) { setError(e.message); } }, []);
  useEffect(() => { if (given && signedIn) look(given); }, [given, signedIn, look]);
  const close = () => { if (signedIn) forget(); setSheet(null); };
  const join = async () => {
    await api(`/api/competitions/${c.code}`, { method: 'POST' });
    forget(); await load(); setSheet(null); setTab('compete');
    say(c.mode === 'duel' ? 'Challenge accepted. The clock is ticking!' : `You are in ${c.name}.`, 'good');
  };
  return (
    <Sheet title={c ? c.name : 'Join with a code'} onClose={close}>
      {!signedIn ? <SignIn title="You have been invited">Sign in to accept. We will remember the invite.</SignIn>
        : c ? <>
          <div className="lineup">{c.players.map((p, i) => <span key={i}><span className="avatar big">{p.avatar}</span>{p.name}</span>)}</div>
          <p className="center">{{ duel: 'A one-on-one duel', race: 'A race', crew: 'A crew, scored weekly' }[c.mode]} by {c.metric}{c.mode === 'duel' ? `, ${count(c.hours / 24, 'day')} from when you accept` : ''}.</p>
          {c.joined ? <p className="center">You are already in this one.</p> : c.state === 'over' ? <p className="center">This one is over.</p> : c.full ? <p className="center">This one is full.</p>
            : <Act className="primary wide huge" run={join} onError={e => setError(e.message)}>{c.mode === 'duel' ? 'Accept the challenge' : 'Join'}</Act>}</>
          : <form className="search" onSubmit={e => { e.preventDefault(); look(code); }}><input className="code" value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="CODE" aria-label="Invite code" autoCapitalize="characters" autoComplete="off" /><button className="primary" disabled={code.trim().length < 6}>Look up</button></form>}
      {error && <p className="card error" role="alert">{error}</p>}
    </Sheet>
  );
}

export function ManageSheet({ c }) {
  const { setSheet, load, say } = useGame();
  const [sure, setSure] = useState(false), forfeit = c.mode === 'duel' && c.state === 'on';
  const leave = async () => { await api(`/api/competitions/${c.code}`, { method: 'DELETE' }); await load(); setSheet(null); };
  return (
    <Sheet title={c.name} onClose={() => setSheet(null)}>
      {c.state !== 'over' && !(c.mode === 'duel' && c.state === 'on') && <><p className="center">Invite code</p><p className="led led-text code-big">{c.code}</p>
        <button className="primary wide" onClick={() => invite(c, say)}><Icon name="share" size={18} />Share the invite</button></>}
      {c.state === 'over' ? <p>Finished duels and races stay here for a week.</p> : !sure ? <button className="text danger" onClick={() => setSure(true)}>{forfeit ? 'Forfeit' : c.state === 'waiting' ? 'Cancel' : 'Leave'}</button>
        : <Act className="danger wide" run={leave} onError={e => say(e.message)}>{forfeit ? 'Yes, hand them the win' : 'Yes, leave'}</Act>}
    </Sheet>
  );
}
