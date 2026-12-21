'use client';
// Shows who is signed in, with sign-in and sign-out links.
// sessionUser also finishes Google sign-in (see lib/auth/session.js).
import { useEffect, useState } from 'react';
import { authClient } from '../lib/auth/client.js';
import { sessionUser } from '../lib/auth/session.js';

export default function AccountBar() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    sessionUser().then(setUser);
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
