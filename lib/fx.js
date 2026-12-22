// Sound and vibration. Sounds are synthesised, so there is nothing to download.
let ctx, muted = false;
export const setMuted = m => { muted = m; };

function note(freq, at, length, { type = 'triangle', gain = 0.12, to } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + length + 0.05);
}
const TUNES = {
  bet: () => { note(520, 0, .09, { type: 'square', gain: .05 }); note(780, .08, .14, { type: 'square', gain: .05 }); },
  stamp: () => { note(150, 0, .16, { type: 'sine', gain: .4, to: 45 }); note(900, 0, .03, { type: 'square', gain: .05 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * .09, .35)),
  reward: () => { note(988, 0, .1); note(1319, .08, .3); },
  badge: () => [784, 988, 1175, 1568].forEach((f, i) => note(f, i * .07, .5, { type: 'sine', gain: .12 })),
  miss: () => { note(330, 0, .25); note(247, .2, .4); },
  nudge: () => { note(880, 0, .12, { type: 'sine' }); note(660, .13, .25, { type: 'sine' }); },
};
const BUZZ = { bet: 30, stamp: [60], win: [80, 40, 80, 40, 200], reward: 25, badge: [40, 30, 90], miss: 200, nudge: [60, 60, 60] };

export function play(name) {
  try { navigator.vibrate?.(BUZZ[name]); } catch {}
  if (muted) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    TUNES[name]();
  } catch {}
}
