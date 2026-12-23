'use client';
// Sign in with Google, or with a one-time code sent by email. New players get an account on first sign-in.
import { useState } from 'react';
import '../../globals.css';
import { authClient } from '../../../lib/auth/client.js';

const message = e => e?.message || 'Something went wrong. Try again.';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(fn) {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  const google = () => run(() => authClient.signIn.social({ provider: 'google', callbackURL: '/' }));
  const sendCode = e => {
    e.preventDefault();
    run(async () => { await authClient.emailOtp.sendVerificationOtp({ email, type: 'sign-in' }); setSent(true); });
  };
  const verify = e => {
    e.preventDefault();
    run(async () => { await authClient.signIn.emailOtp({ email, otp: code.trim() }); location.assign('/'); });
  };

  return (
    <main className="auth">
      <h1>🚌 BussiBet</h1>
      <p className="muted">Sign in to save your bets and points, and to appear on the leaderboard.</p>
      <button className="primary wide" onClick={google} disabled={busy}>Continue with Google</button>
      <p className="muted center">or get a code by email</p>
      {!sent ? (
        <form className="row" onSubmit={sendCode}>
          <input type="email" required placeholder="you@example.com" aria-label="Email" autoComplete="email"
            value={email} onChange={e => setEmail(e.target.value)} />
          <button disabled={busy}>Send code</button>
        </form>
      ) : (
        <form className="row" onSubmit={verify}>
          <input inputMode="numeric" required placeholder="Code from the email" aria-label="Code" autoComplete="one-time-code"
            value={code} onChange={e => setCode(e.target.value)} />
          <button disabled={busy}>Sign in</button>
        </form>
      )}
      {sent && <button className="link" onClick={() => { setSent(false); setCode(''); }}>Use another email</button>}
      {error && <p className="card error" role="alert">{error}</p>}
      <p><a href="/">← Back to the game</a></p>
    </main>
  );
}
