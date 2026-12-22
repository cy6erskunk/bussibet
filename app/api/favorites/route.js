// POST { city, stop }: star a stop. DELETE { city, stopId }: unstar it. Both answer with the full list.
import { asPlayer, body } from '../../../lib/api.js';
import { addFavorite, listFavorites, removeFavorite } from '../../../lib/reminders.js';

export const POST = req => asPlayer(req, async ({ db, user, now }) => {
  const { city, stop } = await body(req);
  await addFavorite(db, user, city, stop, now);
  return { favorites: await listFavorites(db, user) };
});
export const DELETE = req => asPlayer(req, async ({ db, user }) => {
  const { city, stopId } = await body(req);
  await removeFavorite(db, user, city, stopId);
  return { favorites: await listFavorites(db, user) };
});
