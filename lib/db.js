// Postgres access. One small interface, { query, tx }, so tests can swap in PGlite.
import pg from 'pg';

let db;

export function setDb(next) { db = next; }

export function getDb() {
  if (db) return db;
  if (!process.env.DATABASE_URL) throw new Error('Saving scores is not set up: DATABASE_URL is missing.');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  db = fromPool(pool);
  return db;
}

export function fromPool(pool) {
  return {
    query: (text, params) => pool.query(text, params),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({ query: (text, params) => client.query(text, params) });
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

// Applies db/migrations/*.sql in name order, once each. `files` is [[name, sql], ...].
export async function migrate(db, files) {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));
  const applied = [];
  for (const [name, sql] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    if (done.has(name)) continue;
    await db.tx(async t => {
      await t.query(sql);
      await t.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    });
    applied.push(name);
  }
  return applied;
}
