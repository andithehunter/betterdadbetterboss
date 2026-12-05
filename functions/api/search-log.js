// Stores one search term per request: the term, the date and how many days it found.
// No IP address, no user agent, no cookie, no exact time.
import { ensureTable } from './_db.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return new Response(null, { status: 204 });
  let body;
  try { body = await request.json(); } catch { return new Response(null, { status: 400 }); }
  const term = String(body.q || '').toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 60);
  const hits = Math.max(0, Math.min(365, parseInt(body.n, 10) || 0));
  if (term.length < 3) return new Response(null, { status: 204 });
  const day = new Date().toISOString().slice(0, 10);
  await ensureTable(env.DB);
  await env.DB.prepare(
    'INSERT INTO searches (term, day, hits, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT(term, day) DO UPDATE SET n = n + 1, hits = ?3'
  ).bind(term, day, hits).run();
  if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM searches WHERE day < date('now', '-12 months')").run();
  return new Response(null, { status: 204 });
}
