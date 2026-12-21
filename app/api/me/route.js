// Who is signed in. The game screen uses this to show the account bar.
import { currentUser } from '../../../lib/auth/server.js';

export async function GET() {
  const user = await currentUser();
  return Response.json({ user: user && { id: user.id, name: user.name, email: user.email } },
    { headers: { 'cache-control': 'private, no-store' } });
}
