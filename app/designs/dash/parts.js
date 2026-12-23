'use client';
// The instruments: dials, odometer, warning lamps, push button.
import { useEffect, useState } from 'react';

const SWEEP = 135, at = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)]; };
const arc = (a, b, r) => { const [x1, y1] = at(a, r), [x2, y2] = at(b, r); return `M${x1} ${y1}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x2} ${y2}`; };

// A round gauge. `marks`: labelled values. `red`: where the red zone starts (or [from, to]). The needle starts at rest and sweeps up.
export function Dial({ value, min = 0, max, marks, minor, red, sweep = SWEEP, label, className = '', format = x => x, title, children }) {
  const turn = v => -sweep + 2 * sweep * (Math.max(min, Math.min(max, v)) - min) / (max - min);
  const [shown, show] = useState(min);
  useEffect(() => { const i = requestAnimationFrame(() => show(value ?? min)); return () => cancelAnimationFrame(i); }, [value, min]);
  const small = []; for (let v = min; v <= max + 1e-6; v += minor) small.push(v);
  const zone = red == null ? null : Array.isArray(red) ? red : [red, max], hot = v => zone && v >= zone[0] - 1e-6 && v <= zone[1] + 1e-6;
  return (
    <div className={`dial ${className}`} role="img" aria-label={title}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r="99" className="face" />
        {zone && <path d={arc(turn(zone[0]), turn(zone[1]), 90)} className="zone" />}
        {small.map(v => { const d = turn(v), big = marks.some(m => Math.abs(m - v) < 1e-6), [x1, y1] = at(d, 93), [x2, y2] = at(d, big ? 80 : 86); return <line key={v} x1={x1} y1={y1} x2={x2} y2={y2} className={`tick ${big ? 'big' : ''} ${hot(v) ? 'hot' : ''}`} />; })}
        {marks.map(m => { const [x, y] = at(turn(m), 66); return <text key={m} x={x} y={y} className={`mark ${hot(m) ? 'hot' : ''}`}>{format(m)}</text>; })}
        {label && <text x="100" y="66" className="unit">{label}</text>}
        <g className="needle" style={{ transform: `rotate(${turn(shown)}deg)`, opacity: value == null ? .25 : 1 }}><path d="M97.4 104L99 18h2l1.600 86z" /></g>
        <circle cx="100" cy="100" r="11" className="hub" />
      </svg>
      {children}
    </div>
  );
}

// Number drums, the way a mileage counter turns over.
export function Odometer({ value, digits = 6 }) {
  const text = String(Math.max(0, value)).padStart(digits, '0');
  return <span className="odo" role="img" aria-label={`${value} points`}>{[...text].map((c, i) => <span key={i} className={i === digits - 1 ? 'last' : ''} aria-hidden="true"><i style={{ transform: `translateY(${-c * 10}%)` }}>{'0123456789'.split('').map(d => <b key={d}>{d}</b>)}</i></span>)}</span>;
}

const LAMPS = {
  streak: 'M12 3c.5 3.500 5.500 5.500 5.500 11a5.500 5.500 0 0 1-11 0c0-2.200 1-3.700 2.300-4.800.2 1.400.8 2.100 1.700 2.300C10.300 8.500 10.600 5.500 12 3z',
  shield: 'M12 3l7 2.500v5.500c0 4.500-3 7.800-7 9.500-4-1.700-7-5-7-9.500V5.500z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4', rides: 'M5 17V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11zM5 12h14M7.500 17v2.500M16.500 17v2.500',
};
export const Lamp = ({ icon, text, tone, label }) => (
  <span className={`lamp ${tone || ''}`} role="img" aria-label={label}>{icon ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={LAMPS[icon]} /></svg> : <b aria-hidden="true">{text}</b>}</span>
);

export const Push = ({ children, note, lit, className = '', ...rest }) => (
  <button className={`push ${lit ? 'lit' : ''} ${className}`} {...rest}><span><b>{children}</b>{note && <small>{note}</small>}</span></button>
);
export const Lever = ({ on, onChange, disabled, label }) => (
  <button type="button" className={`lever ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>
);
