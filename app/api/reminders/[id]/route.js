// PATCH { enabled }: switch a reminder on or off. DELETE: remove it.
import { asPlayer, body, numericId } from '../../../../lib/api.js';
import { listReminders, removeReminder, setReminder } from '../../../../lib/reminders.js';

export const PATCH = (req, { params }) => asPlayer(req, async ({ db, user }) => {
  const id = numericId(await params, 'reminder');
  await setReminder(db, user, id, (await body(req)).enabled);
  return { reminders: await listReminders(db, user) };
});
export const DELETE = (req, { params }) => asPlayer(req, async ({ db, user }) => {
  await removeReminder(db, user, numericId(await params, 'reminder'));
  return { reminders: await listReminders(db, user) };
});
