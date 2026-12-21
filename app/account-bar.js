'use client';
// Shows who is signed in, with sign-in and sign-out links.
// Uses the auth client's getSession: after Google sign-in, the page URL carries a one-time
// `neon_auth_session_verifier`, and this call exchanges it for the session cookie.
import { useEffect, useState } from 'react';
import { authClient } from '../lib/auth/client.js';

export default function AccountBar() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    authClient.getSession().then(r => setUser(r?.data?.user ?? null), () => setUser(null));
  }, []);
  if (user === undefined) return <div className="account muted">&nbsp;</div>;
  if (!user) return <div className="account muted">Not signed in · <a href="/auth/sign-in">Sign in</a> to bet on real buses</div>;
  const signOut = async () => { try { await authClient.signOut(); } finally { location.reload(); } };
  return (
    <div className="account muted">
      Signed in as {user.name || user.email} · <button className="link" onClick={signOut}>Sign out</button>
    </div>
  );
}
