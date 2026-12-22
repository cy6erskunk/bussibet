// GET: send every reminder that is due. Vercel Cron calls it daily (vercel.json); call it every
// minute or so from any scheduler for on-time pushes. Safe to repeat. Protected when CRON_SECRET is set.
import { getDb } from '../../../../lib/db.js';
import * as feeds from '../../../../lib/feeds.js';
import { send } from '../../../../lib/push.js';
import { tick } from '../../../../lib/reminders.js';

export const maxDuration = 60;

export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!process.env.DATABASE_URL) return Response.json({ error: 'Not set up' }, { status: 503 });
  try {
    return Response.json(await tick(getDb(), feeds, send, Math.floor(Date.now() / 1000)), { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    console.error('tick failed', e);
    return Response.json({ error: 'Failed' }, { status: 500 });
  }
}
