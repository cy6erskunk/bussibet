// Neon Auth on the server. Created on first use, so builds work without the env vars.
// NEON_AUTH_BASE_URL comes from the Vercel Neon integration; NEON_AUTH_COOKIE_SECRET is added by hand.
import { createNeonAuth } from '@neon/auth/next/server';

let auth;
export function getAuth() {
  if (!auth) {
    if (!process.env.NEON_AUTH_BASE_URL || !process.env.NEON_AUTH_COOKIE_SECRET)
      throw new Error('Sign-in is not set up: NEON_AUTH_BASE_URL and NEON_AUTH_COOKIE_SECRET are required.');
    auth = createNeonAuth({
      baseUrl: process.env.NEON_AUTH_BASE_URL,
      cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET },
    });
  }
  return auth;
}

// The signed-in user, or null. Never throws, so pages still render when auth is not configured.
export async function currentUser() {
  try {
    const { data } = await getAuth().getSession();
    return data?.user ?? null;
  } catch {
    return null;
  }
}
