// Shared helpers for the anonymous search log (Cloudflare D1, binding "DB").
export async function ensureTable(db) {
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS searches (term TEXT NOT NULL, day TEXT NOT NULL, hits INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (term, day))'
  ).run();
}
