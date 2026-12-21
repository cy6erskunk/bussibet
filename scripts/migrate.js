// Applies pending migrations to DATABASE_URL. Runs before `next build`, so each Vercel
// deployment (and each preview's own Neon branch) gets the schema its code expects.
// Skips quietly when DATABASE_URL is not set (local builds, Docker).
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { fromPool, migrate } from '../lib/db.js';

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.log('migrate: DATABASE_URL not set, skipping.');
  process.exit(0);
}
const dir = new URL('../db/migrations/', import.meta.url);
const names = (await readdir(dir)).filter(n => n.endsWith('.sql'));
const files = await Promise.all(names.map(async n => [n, await readFile(new URL(n, dir), 'utf8')]));
const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const applied = await migrate(fromPool(pool), files);
  console.log(applied.length ? `migrate: applied ${applied.join(', ')}` : 'migrate: up to date');
} finally {
  await pool.end();
}
