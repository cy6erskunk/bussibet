'use client';
// Small pieces shared by the screens.
import { useEffect, useRef, useState } from 'react';
import { useNow } from './store.js';

export const clock = t => new Date(t * 1000).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Helsinki' });
export const span = s => s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor(s % 86400 / 3600)} h` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`
  : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const minutes = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)}` : `${Math.max(0, Math.floor(s / 60))} min`;
export const metres = m => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
export const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const day = t => new Date(t * 1000).toLocaleDateString('en-CA', { timeZone: 'Europe/Helsinki' });
export const dayPrefix = (t, now) => day(t) === day(now) ? '' : new Date(t * 1000).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'Europe/Helsinki' }) + ' ';

const PATHS = {
  play: 'M6 21V3M6 4h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6M9.5 8.5h5',
  rides: 'M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2.5a1.5 1.5 0 0 0 0 3V16a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2.5a1.5 1.5 0 0 0 0-3zM14.5 6v2M14.5 11v2M14.5 16v2',
  compete: 'M7 4h10v5a5 5 0 0 1-10 0zM7 5H4v1a4 4 0 0 0 3 3.9M17 5h3v1a4 4 0 0 1-3 3.9M12 14v3M8.5 20h7M10 17h4v3h-4z',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  close: 'M6 6l12 12M18 6 6 18', bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4', share: 'M12 15V4M8 7.5 12 3.5l4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7',
  plus: 'M12 5v14M5 12h14', chevron: 'M9 5l7 7-7 7', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', sound: 'M4 10v4h3l5 4V6L7 10zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  crowd: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.5 3-5.5 6.5-5.5s5.9 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.2M18 15c2 .8 3.2 2.5 3.5 5',
};
export const Icon = ({ name, size = 22 }) => (
  <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
export const Star = ({ on, size = 24 }) => (
  <svg className={`ico star ${on ? 'on' : ''}`} width={size} height={size} viewBox="0 0 24 24" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" /></svg>
);
export const Line = ({ children, big }) => <span className={`line ${big ? 'big' : ''}`}>{children}</span>;
export const Bar = ({ value, tone = '' }) => <span className={`bar ${tone}`}><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} /></span>;

export function Countdown({ to, short }) {
  const left = to - useNow(1000);
  return short ? minutes(left) : span(Math.max(0, left));
}

// Counts up (or down) to a number when it changes.
export function Counter({ value, from, ms = 900 }) {
  const [shown, set] = useState(from ?? value), last = useRef(from ?? value);
  useEffect(() => {
    const start = last.current, t0 = performance.now();
    if (start === value) return set(value);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { last.current = value; return set(value); }
    let id;
    const step = t => {
      const p = Math.min(1, (t - t0) / ms);
      last.current = Math.round(start + (value - start) * (1 - (1 - p) ** 3));
      set(last.current);
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value, ms]);
  return shown;
}

// A panel that slides up from the bottom. <dialog> keeps focus inside and closes on Escape.
export function Sheet({ title, onClose, children, className = '', head }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); if (!d.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') d.focus(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} tabIndex={-1} className={`sheet ${className}`} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-body">
        <div className="sheet-head">{head || <h2>{title}</h2>}<button className="round" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        {children}
      </div>
    </dialog>
  );
}

// A button that shows it is working and reports errors through `onError`.
export function Act({ run, onError, children, className = '', ...rest }) {
  const [busy, setBusy] = useState(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return (
    <button {...rest} className={`${className} ${busy ? 'busy' : ''}`} disabled={rest.disabled || busy} onClick={async () => {
      setBusy(true);
      try { await run(); } catch (e) { onError?.(e); } finally { if (alive.current) setBusy(false); }
    }}>{children}</button>
  );
}
export const Toggle = ({ on, onChange, label, note, disabled }) => (
  <label className={`toggle ${disabled ? 'off' : ''}`}><span className="grow">{label}{note && <small>{note}</small>}</span>
    <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={e => onChange(e.target.checked)} /><i aria-hidden="true" /></label>
);
export const Segments = ({ value, onChange, options, label }) => (
  <div className="segments" role="group" aria-label={label}>{options.map(([v, text]) =>
    <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>
);
export const SignIn = ({ title, children }) => (
  <div className="card cta"><b>{title}</b><p>{children}</p><a className="btn primary" href="/auth/sign-in">Sign in</a></div>
);
export async function share(data, say) {
  try {
    if (navigator.share) return await navigator.share(data);
    await navigator.clipboard.writeText(data.url || data.text); say('Link copied. Paste it to a friend.');
  } catch (e) { if (e.name !== 'AbortError') say('Could not share. Copy the code instead.'); }
}
