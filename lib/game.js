// The game screen. Plain DOM code, started once by app/page.js after the markup renders.
import * as Core from './core.js';
import { Providers } from './providers.js';

let started = false;
export function start(L) {
  if (started) return; started = true;
  const $ = id => document.getElementById(id);
  const now = () => Math.floor(Date.now() / 1000);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const clock = t => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const span = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  const fresh = () => ({ player: { points: 0, streak: 0, best: 0, wins: 0, losses: 0 }, bets: [] });
  let save = { real: fresh(), demo: fresh(), city: 'hsl' };
  try { save = { ...save, ...JSON.parse(localStorage.getItem('bussibet') || '{}') }; } catch {}
  const persist = () => localStorage.setItem('bussibet', JSON.stringify(save));
  const game = (city = save.city) => city === 'demo' ? save.demo : save.real;
  let stop = null, deps = [], lastPos = null, watching = null, fakeAtStop = false;

  function toast(msg) {
    $('toast').textContent = msg; $('toast').classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('show'), 4000);
  }
  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = $('confetti'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
    const bits = Array.from({ length: 140 }, () => ({ x: Math.random() * c.width, y: -Math.random() * c.height * .5, v: 2 + Math.random() * 4,
      h: Math.random() * 360, e: Math.random() < .08 ? '🚌' : null }));
    let n = 0; (function frame() {
      x.clearRect(0, 0, c.width, c.height);
      for (const b of bits) { b.y += b.v; b.x += Math.sin((b.y + b.h) / 30);
        if (b.e) { x.font = '24px serif'; x.fillText(b.e, b.x, b.y); } else { x.fillStyle = `hsl(${b.h} 90% 60%)`; x.fillRect(b.x, b.y, 8, 12); } }
      if (++n < 200) requestAnimationFrame(frame); else x.clearRect(0, 0, c.width, c.height);
    })();
  }
  const buzz = p => navigator.vibrate && navigator.vibrate(p);

  const getPos = () => new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('This browser has no location support.'));
    navigator.geolocation.getCurrentPosition(p => ok(lastPos = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }),
      e => no(new Error(e.code === 1 ? 'Location is blocked. Allow it in your browser settings.' : 'Could not get your location. Try again outdoors.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
  });

  function header() {
    const p = game().player, l = Core.level(p.points);
    $('points').textContent = p.points;
    $('streak').textContent = p.streak ? `🔥 ${p.streak} (×${Core.streakMultiplier(p.streak).toFixed(1)})` : 'no streak yet';
    $('levelName').textContent = `Lv ${l.number} · ${l.title}${save.city === 'demo' ? ' (practice)' : ''}`;
    $('levelNext').textContent = l.next ? `${l.next - p.points} to next` : 'max level';
    $('levelBar').style.width = l.progress * 100 + '%';
    const open = [...save.real.bets, ...save.demo.bets].filter(b => b.status === 'open').length;
    $('openCount').textContent = open ? `(${open})` : '';
  }

  // Map of the listed stops. Tapping a pin opens that stop. The list still works if the map library fails to load.
  let map = null, pins = null;
  function showMap(list, me) {
    $('map').hidden = !L || !list.length;
    if ($('map').hidden) return;
    if (!map) {
      map = L.map('map');
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
      pins = L.layerGroup().addTo(map);
    }
    pins.clearLayers(); map.invalidateSize();
    const markers = list.map(s => {
      const m = L.circleMarker([s.lat, s.lon], { radius: 11, color: '#14123a', weight: 3, fillColor: '#ffd23f', fillOpacity: 1 })
        .bindTooltip(esc(`${s.name} ${s.code}`)).addTo(pins);
      m.on('click', () => { markers.forEach(x => x.setStyle({ fillColor: '#ffd23f' })); m.setStyle({ fillColor: '#3ee68a' }); openStop(s); });
      return m;
    });
    const points = list.map(s => [s.lat, s.lon]);
    if (me) {
      L.circleMarker([me.lat, me.lon], { radius: 8, color: '#fff', weight: 3, fillColor: '#2f7bff', fillOpacity: 1 }).bindTooltip('You').addTo(pins);
      // Frame you and the five closest stops, so the pins stay easy to tap.
      points.splice(5); points.push([me.lat, me.lon]);
    }
    map.fitBounds(points, { padding: [30, 30], maxZoom: 17 });
  }

  function showStops(list, me) {
    showMap(list, me);
    $('board').innerHTML = '';
    $('stops').innerHTML = list.map((s, i) => `<button class="stop" data-i="${i}">🚏 ${esc(s.name)} <span class="muted">${esc(s.code)}${s.distance != null && save.city !== 'demo' ? ` · ${Math.round(s.distance)} m` : ''}</span></button>`).join('')
      || '<p class="muted">No bus stops found.</p>';
    $('stops').onclick = e => { const b = e.target.closest('[data-i]'); if (b) openStop(list[b.dataset.i]); };
  }
  async function openStop(s) {
    stop = s; deps = []; $('stops').innerHTML = ''; $('board').innerHTML = '<p>Loading buses…</p>';
    try { deps = await Providers[save.city].departures(s); board(); }
    catch (e) { $('board').innerHTML = `<p class="card">${esc(e.message)}</p>`; }
  }
  function board() {
    if (!stop) return;
    const later = save.city === 'hsl' ? '<div class="row"><input type="datetime-local" id="from" aria-label="Show buses from"><button id="jump">Show later buses</button></div>' : '';
    $('board').innerHTML = `<h2>🚏 ${esc(stop.name)} <span class="muted">${esc(stop.code)}</span></h2>${later}` + (deps.map((d, i) => {
      if (d.cancelled) return '';
      const pts = Core.basePoints(d.scheduled - now()), mine = game().bets.some(b => b.id === d.id && b.status !== 'void');
      const day = new Date(d.scheduled * 1000).toDateString() === new Date().toDateString() ? '' : new Date(d.scheduled * 1000).toLocaleDateString([], { weekday: 'short' }) + ' ';
      return `<div class="card top"><span class="line">${esc(d.line)}</span><span class="grow">${esc(d.headsign)}<br><span class="muted">${day}${clock(d.scheduled)} · in ${span(Math.max(0, d.scheduled - now()))}${d.live ? ' <span class="live">● live</span>' : ''}</span></span>
        <button class="primary" data-bet="${i}" ${!pts || mine ? 'disabled' : ''}>${mine ? '✓ In' : pts ? `+${pts}` : 'Closed'}</button></div>`;
    }).join('') || '<p class="muted">No upcoming buses here.</p>');
  }

  $('board').onclick = async e => {
    if (e.target.id === 'jump') {
      const t = new Date($('from').value).getTime() / 1000;
      if (!t) return toast('Pick a date and time first.');
      try { deps = await Providers.hsl.departures(stop, Math.floor(Math.max(t, now()))); board(); } catch (err) { toast(err.message); }
      return;
    }
    const btn = e.target.closest('[data-bet]'); if (!btn) return;
    const d = deps[btn.dataset.bet], g = game(), err = Core.validateBet(g.bets, d, now());
    if (err) return toast(err);
    const lead = d.scheduled - now();
    g.bets.push({ ...d, stop, city: save.city, lead, points: Core.basePoints(lead), placed: now(), status: 'open' });
    persist(); header(); board(); buzz(40);
    toast(`Bet on! Line ${d.line} at ${clock(d.scheduled)} is worth ${Core.basePoints(lead)} pts. Don't be late.`);
  };

  function rides() {
    const all = game().bets, t = now();
    const open = all.filter(b => b.status === 'open').sort((a, b) => a.scheduled - b.scheduled);
    const done = all.filter(b => b.status !== 'open').sort((a, b) => b.settled - a.settled).slice(0, 30);
    $('tab-rides').innerHTML = (open.map(b => {
      const w = Core.windowOf(b), left = b.expected - t, late = Math.round((b.expected - b.scheduled) / 60);
      const dist = lastPos && b.city !== 'demo' ? Core.distance(lastPos, b.stop) : null;
      let pace = 'Tap check-in once you reach the stop.';
      if (dist != null && dist > Core.RADIUS) {
        const speed = dist / Math.max(left, 1);
        pace = `${Math.round(dist)} m to go · ${left <= 0 ? '🚨 RUN!' : speed < 1 ? '😌 stroll' : speed < 1.7 ? '🚶 walk briskly' : speed < 3.5 ? '🏃 jog!' : '😱 needs a miracle'}`;
      } else if (dist != null) pace = '✅ You are at the stop!';
      // Progress of the bus over the last 15 minutes of its approach.
      const bus = Math.max(0, Math.min(1, 1 - left / 900)) * 82;
      return `<div class="card"><div class="top"><span class="line">${esc(b.line)}</span><span class="grow">${esc(b.stop.name)} <span class="muted">${esc(b.stop.code)}</span><br><span class="muted">${esc(b.headsign)} · ${clock(b.scheduled)}${late ? ` (${late > 0 ? '+' : ''}${late} min)` : ''}</span></span><b>+${b.points}</b></div>
        <div class="big">${left > 0 ? span(left) : 'AT STOP'}</div>
        <div class="road"><span class="bus" style="left:${bus}%">🚌</span><span class="flag">🚏</span></div>
        <p class="pace">${pace}</p>
        <button class="go" data-check="${esc(b.id)}" ${t < w.opens ? 'disabled' : ''}>${t < w.opens ? `Check-in opens in ${span(w.opens - t)}` : '📍 CHECK IN'}</button>
        ${b.city === 'demo' ? `<p><label><input type="checkbox" data-fake ${fakeAtStop ? 'checked' : ''}> Pretend I'm at the stop</label></p>` : ''}
        ${t - b.placed < 60 ? `<button data-undo="${esc(b.id)}">Undo bet</button>` : ''}</div>`;
    }).join('') || '<p class="card">No open rides. Call a bus on the Bet tab! 🎯</p>')
      + (done.length ? '<h3>History</h3>' : '') + done.map(b => `<div class="card top ${b.status}"><span class="line">${esc(b.line)}</span><span class="grow">${esc(b.stop.name)}<br><span class="muted">${new Date(b.scheduled * 1000).toLocaleDateString()} ${clock(b.scheduled)}</span></span><b>${b.status === 'won' ? `+${b.won}${b.sprint ? ' 🏃' : ''}` : b.status === 'lost' ? 'missed' : 'void'}</b></div>`).join('');
  }

  $('tab-rides').onclick = async e => {
    const g = game();
    if (e.target.dataset.undo) {
      const b = g.bets.find(x => x.id === e.target.dataset.undo);
      if (b && now() - b.placed < 60) g.bets.splice(g.bets.indexOf(b), 1);
      persist(); header(); rides(); return;
    }
    if (e.target.matches('[data-fake]')) { fakeAtStop = e.target.checked; return; }
    const id = e.target.dataset.check; if (!id) return;
    const b = g.bets.find(x => x.id === id);
    try {
      await refresh(b);
      if (b.status !== 'open') return;
      const pos = b.city === 'demo' && fakeAtStop ? { lat: b.stop.lat, lon: b.stop.lon, accuracy: 5 } : await getPos();
      const r = Core.checkIn(b, pos, now());
      if (r.ok) {
        const won = Core.settle(g.player, b, 'won', now());
        confetti(); buzz([80, 40, 80, 40, 200]);
        toast(`🎉 Caught it! +${won} pts${b.sprint ? ' · Photo finish bonus!' : ''}`);
      } else {
        buzz(200);
        toast({ far: `You're ${r.distance} m from the stop. Get within ${r.allowed} m!`, early: 'Check-in is not open yet.',
          late: 'That bus has gone.', accuracy: `GPS is too vague (±${r.accuracy} m). Step into the open and retry.` }[r.reason]);
        if (r.reason === 'late') Core.settle(g.player, b, 'lost', now());
      }
    } catch (err) { toast(err.message); }
    persist(); header(); rides();
  };

  // Pull the latest prediction for an open bet. Keeps the old one if the bus left the feed.
  async function refresh(b) {
    if (b.city === 'demo') return;
    try {
      const list = await Providers[b.city].departures(b.stop, b.scheduled - 1800);
      const d = list.find(x => x.id === b.id);
      if (!d) return;
      if (d.cancelled) { Core.settle(game(b.city).player, b, 'void', now()); toast(`Line ${b.line} was cancelled. No penalty.`); return; }
      Object.assign(b, { expected: d.expected, expectedDep: d.expectedDep, live: d.live });
    } catch {}
  }

  let busy = false;
  async function sweep() {
    if (busy) return; busy = true;
    for (const g of [save.real, save.demo]) for (const b of g.bets.filter(x => x.status === 'open')) {
      // Only poll near arrival; always re-check before declaring a miss.
      if (b.expected - now() < 1800) await refresh(b);
      if (b.status === 'open' && now() > Core.windowOf(b).closes) { Core.settle(g.player, b, 'lost', now()); toast(`Line ${b.line} left without you. Streak reset.`); }
    }
    persist(); header(); busy = false;
  }

  function trophies() {
    const g = game(), p = g.player;
    $('tab-trophies').innerHTML = `<div class="card">Caught <b>${p.wins}</b> · Missed <b>${p.losses}</b> · Best streak <b>${p.best}</b></div><div class="grid">`
      + Core.badges(p, g.bets).map(([i, n, d, got]) => `<div class="card ${got ? '' : 'locked'}"><div class="icon">${i}</div><b>${n}</b><div class="muted">${d}</div></div>`).join('')
      + `</div><div class="card"><b>How scoring works</b><p class="muted">The earlier you call it, the more it pays: 5 min ahead ${Core.basePoints(300)}, 1 hour ${Core.basePoints(3600)}, 1 day ${Core.basePoints(86400)} points. Each win in a row adds 10% (up to double). Arrive in the last minute for +15.</p></div>`;
  }

  function setCity(c) {
    save.city = c; persist(); stop = null; $('city').value = c; $('stops').innerHTML = ''; $('board').innerHTML = ''; $('map').hidden = true;
    $('keyBox').hidden = c !== 'hsl';
    const cr = Providers[c].credit; $('credit').textContent = typeof cr === 'function' ? cr() : cr;
    header();
    if (c === 'demo') Providers.demo.nearby(lastPos).then(showStops);
  }
  $('city').onchange = e => setCity(e.target.value);
  $('locate').onclick = async () => {
    $('stops').innerHTML = '<p>Finding stops…</p>';
    try {
      const pos = save.city === 'demo' ? await getPos().catch(() => null) : await getPos();
      showStops(await Providers[save.city].nearby(pos), pos);
    } catch (e) { $('stops').innerHTML = `<p class="card">${esc(e.message)}</p>`; }
  };
  $('searchForm').onsubmit = async e => {
    e.preventDefault(); const q = $('query').value.trim(); if (!q) return;
    $('stops').innerHTML = '<p>Searching…</p>';
    try { showStops(await Providers[save.city].search(q)); } catch (err) { $('stops').innerHTML = `<p class="card">${esc(err.message)}</p>`; }
  };
  $('keyForm').onsubmit = e => { e.preventDefault(); localStorage.setItem('hslKey', $('key').value.trim()); $('key').value = ''; $('keyBox').open = false; toast('Key saved on this device.'); };
  document.querySelector('nav').onclick = e => {
    const tab = e.target.closest('[data-tab]')?.dataset.tab; if (!tab) return;
    for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.tab === tab);
    for (const n of ['bet', 'rides', 'trophies']) $('tab-' + n).hidden = n !== tab;
    if (tab === 'rides') { rides(); startWatch(); } else if (tab === 'trophies') trophies(); else { board(); map?.invalidateSize(); }
  };
  // Live distance for the pace hint, only once there is a real ride to track.
  function startWatch() {
    if (watching != null || !navigator.geolocation || !save.real.bets.some(b => b.status === 'open')) return;
    watching = navigator.geolocation.watchPosition(p => lastPos = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }, () => {}, { enableHighAccuracy: true });
  }

  setCity(save.city);
  // Show nearby stops straight away if location was already allowed (never prompts on load).
  navigator.permissions?.query({ name: 'geolocation' }).then(r => { if (r.state === 'granted' && save.city !== 'demo') $('locate').click(); }).catch(() => {});
  sweep();
  setInterval(sweep, 20000);
  setInterval(() => { if (!$('tab-rides').hidden) rides(); }, 1000);
}
