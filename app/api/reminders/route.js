// POST { city, stop, line?, days, minute }: a weekly reminder. `days`: bit 0 = Monday; `minute`: since midnight, Finnish time.
import { asPlayer, body } from '../../../lib/api.js';
import { addReminder, listReminders } from '../../../lib/reminders.js';

export const POST = req => asPlayer(req, async ({ db, user }) => {
  await addReminder(db, user, await body(req));
  return { reminders: await listReminders(db, user) };
});
