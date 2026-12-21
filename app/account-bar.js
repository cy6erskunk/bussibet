'use client';
// Shows who is signed in, with sign-in and sign-out links.
import { useEffect, useState } from 'react';
import { authClient } from '../lib/auth/client.js';

export default function AccountBar() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    fetch('/api/me').then(r => r.json()).then(d => setUser(d.user), () => setUser(null));
  }, []);
  if (user === undefined) return <div className="account muted">&nbsp;</div>;
  if (!user) return <div className="account muted">Playing on this device only · <a href="/auth/sign-in">Sign in</a></div>;
  const signOut = async () => { try { await authClient.signOut(); } finally { location.reload(); } };
  return (
    <div className="account muted">
      Signed in as {user.name || user.email} · <button className="link" onClick={signOut}>Sign out</button>
    </div>
  );
}
