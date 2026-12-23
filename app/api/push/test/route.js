// POST: send the player a push, so they can see that it works.
import { asPlayer } from '../../../../lib/api.js';
import { send } from '../../../../lib/push.js';

export const POST = req => asPlayer(req, async ({ db, user }) =>
  ({ sent: await send(db, user.id, { title: 'Reminders are on', body: 'This is what a nudge from BussiBet looks like.', tag: 'test', url: '/?tab=me', ttl: 60 }) }));
