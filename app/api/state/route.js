// GET: everything about the player: totals, bets (settling missed ones first), quests, badges, stops, reminders, rivals.
import { asPlayer } from '../../../lib/api.js';
import * as feeds from '../../../lib/feeds.js';
import { playerState } from '../../../lib/state.js';

export const GET = req => asPlayer(req, ({ db, user, now, key }) => playerState(db, feeds, user, now, { key }));
