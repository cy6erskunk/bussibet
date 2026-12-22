// PATCH { nick?, avatar?, prefs? }: how others see the player, and which pushes they want.
import { asPlayer, body } from '../../../lib/api.js';
import { saveProfile } from '../../../lib/state.js';

export const PATCH = req => asPlayer(req, async ({ db, user }) => ({ profile: await saveProfile(db, user, await body(req)) }));
