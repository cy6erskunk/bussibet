'use client';
// The browser's view of who is signed in, shared by the account bar and the game.
// The first call also exchanges the one-time `neon_auth_session_verifier` that Google
// sign-in leaves in the URL for the session cookie, so anything that calls the server
// as the player waits for it first.
import { authClient } from './client.js';

let pending;
export function sessionUser({ refresh = false } = {}) {
  if (refresh || !pending) {
    pending = authClient.getSession(refresh ? { query: { disableCookieCache: true } } : undefined)
      .then(r => r?.data?.user ?? null, () => null);
  }
  return pending;
}
