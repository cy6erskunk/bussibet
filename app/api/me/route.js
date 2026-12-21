// Who is signed in, for server-side callers and debugging. (The account bar uses the auth client.)
import { currentUser } from '../../../lib/auth/server.js';

export async function GET() {
  const user = await currentUser();
  return Response.json({ user: user && { id: user.id, name: user.name, email: user.email } },
    { headers: { 'cache-control': 'private, no-store' } });
}
