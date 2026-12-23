'use client';
// The race to the stop: the bus on the road, you on the pavement, both heading for the shelter.
// Sky follows the time of day in Finland; it snows in winter.
import { local } from '../../lib/calendar.js';

const SKIES = { night: ['#0b0a2a', '#2a2566'], dawn: ['#39306f', '#ff9d6c'], day: ['#3b7dd8', '#a8dcff'], dusk: ['#2b2163', '#ff7a6b'] };
const skyAt = (hour, winter) => {
  const [rise, set] = winter ? [9, 15.5] : [6, 20.5];
  return hour < rise - 1 || hour > set + 1.5 ? 'night' : hour < rise + 1 ? 'dawn' : hour > set - 0.5 ? 'dusk' : 'day';
};
const HOUSES = [[0, 34, 26], [28, 46, 20], [50, 28, 30], [82, 58, 16], [100, 38, 28], [131, 50, 22], [156, 30, 26], [184, 64, 14], [200, 42, 30], [233, 34, 22], [258, 52, 20], [280, 36, 28], [311, 48, 22], [336, 30, 26]];
const FLAKES = Array.from({ length: 26 }, (_, i) => ({ x: i * 53 % 360, d: 4 + i * 7 % 5, w: -(i * 1.7 % 9), r: 0.8 + i % 3 * 0.4 }));

export function Bus({ line }) {
  return (
    <g>
      <rect x="0" y="0" width="74" height="30" rx="5" fill="#ffd23f" />
      <rect x="0" y="21" width="74" height="5" fill="#f0a500" />
      <path d="M58 5h11a3 3 0 0 1 3 3v10H58z" fill="#dff3ff" /><rect x="6" y="5" width="13" height="11" rx="2" fill="#dff3ff" />
      <rect x="22" y="5" width="13" height="11" rx="2" fill="#dff3ff" /><rect x="38" y="5" width="9" height="19" rx="1.5" fill="#dff3ff" /><path d="M42.5 5v19" stroke="#ffd23f" />
      <rect x="50" y="-4" width="22" height="8" rx="2" fill="#0a0920" /><text x="61" y="2.3" fontSize="7" fontWeight="800" textAnchor="middle" fill="#ffb000">{line}</text>
      <circle cx="72" cy="20" r="2" fill="#fff8d0" />
      {[15, 59].map(x => <g key={x} className="wheel" style={{ transformOrigin: `${x}px 30px` }}><circle cx={x} cy="30" r="6" fill="#0a0920" /><circle cx={x} cy="30" r="2.5" fill="#b4b0e0" /><path d={`M${x} 25v10M${x - 5} 30h10`} stroke="#6d68a8" /></g>)}
    </g>
  );
}

// bus: 0 (far) .. 1 (at the stop). you: the same, or null when the distance is unknown.
export function Scene({ line, bus, you, avatar = '🚶', now, moving = true }) {
  const { minute, day } = local(now), month = +day.slice(5, 7), winter = month >= 11 || month <= 3;
  const sky = skyAt(minute / 60, winter), [top, bottom] = SKIES[sky], dark = sky !== 'day', id = `sky-${sky}`;
  const there = you != null && you >= 1;
  return (
    <svg className={`scene ${moving ? 'moving' : ''}`} viewBox="0 0 360 150" role="img" preserveAspectRatio="xMidYMax slice"
      aria-label={`${bus >= 1 ? 'The bus is at the stop' : 'The bus is on its way'}${you == null ? '' : there ? ', and so are you' : ', and you are heading there'}`}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={bottom} /></linearGradient></defs>
      <rect width="360" height="150" fill={`url(#${id})`} />
      {dark ? <><circle cx="300" cy="30" r="12" fill="#fff6d8" opacity=".95" /><circle cx="305" cy="27" r="11" fill={top} />
        {[[30, 20], [70, 38], [110, 16], [160, 30], [205, 14], [240, 40], [338, 52]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.2" fill="#fff" opacity=".8" />)}</>
        : <circle cx="300" cy="32" r="13" fill="#fff3b0" />}
      <g fill={dark ? '#1c1950' : '#6fa3dd'}>{HOUSES.map(([x, h, w]) => <rect key={x} x={x} y={104 - h} width={w} height={h} />)}<path d="M184 40l7-14 7 14z" /></g>
      {dark && <g fill="#ffd97a" opacity=".85">{HOUSES.flatMap(([x, h, w]) => Array.from({ length: 3 }, (_, i) => (x + h + i) % 3 ? <rect key={`${x}-${i}`} x={x + 4 + i * (w - 8) / 3} y={110 - h + (x + i) % 3 * 9} width="3" height="4" /> : null))}</g>}
      <rect y="104" width="360" height="12" fill={winter ? '#e8ecfb' : dark ? '#2f5a4a' : '#7cc47f'} />
      <rect y="114" width="360" height="24" fill="#2b2850" /><path className="road-lines" d="M-40 126H400" stroke="#8d88c4" strokeWidth="2" strokeDasharray="16 12" />
      <rect y="138" width="360" height="12" fill={winter ? '#cfd6f0' : '#4a4680'} />
      <g>{/* the shelter */}
        <rect x="318" y="72" width="3" height="44" fill="#0d0b2a" /><rect x="350" y="72" width="3" height="44" fill="#0d0b2a" /><rect x="312" y="68" width="46" height="5" rx="2" fill="#0d0b2a" />
        <rect x="321" y="76" width="29" height="26" fill="#bfe3ff" opacity=".35" /><rect x="324" y="104" width="23" height="3" fill="#ffd23f" />
        <rect x="304" y="62" width="3" height="54" fill="#0d0b2a" /><rect x="298" y="58" width="15" height="13" rx="3" fill="#ffd23f" /><path d="M302 62h7v5h-7z" fill="#14123a" />
      </g>
      <g className="glide" style={{ transform: `translate(${-60 + bus * 284}px, 92px)` }}><g className="bounce"><Bus line={line} /></g></g>
      {you != null && <g className="glide" style={{ transform: `translate(${there ? 334 : 8 + you * 270}px, ${there ? 101 : 146}px)` }}>
        <text className={there ? '' : 'hop'} fontSize={there ? 17 : 19} textAnchor="middle">{avatar}</text></g>}
      {winter && <g fill="#fff" className="snow">{FLAKES.map((f, i) => <circle key={i} cx={f.x} cy="-4" r={f.r} style={{ animationDuration: `${f.d}s`, animationDelay: `${f.w}s` }} />)}</g>}
    </svg>
  );
}
