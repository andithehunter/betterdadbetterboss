// Weekly report: GET /api/search-stats?days=7 with header "Authorization: Bearer <STATS_KEY>".
import { ensureTable } from './_db.js';

export async function onRequestGet({ request, env }) {
  const auth = request.headers.get('Authorization') || '';
  if (!env.STATS_KEY) return new Response('STATS_KEY missing', { status: 503 });
  if (auth !== 'Bearer ' + env.STATS_KEY) return new Response('Forbidden', { status: 403 });
  if (!env.DB) return Response.json({ error: 'D1 binding DB missing' }, { status: 500 });
  const days = Math.max(1, Math.min(365, parseInt(new URL(request.url).searchParams.get('days'), 10) || 7));
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  await ensureTable(env.DB);
  const { results } = await env.DB.prepare(
    'SELECT term, SUM(n) AS searches, MIN(hits) AS min_hits, MAX(hits) AS max_hits FROM searches WHERE day >= ?1 GROUP BY term ORDER BY searches DESC, term'
  ).bind(since).all();
  const total = results.reduce((s, r) => s + r.searches, 0);
  return Response.json({ since, days, total, terms: results }, { headers: { 'Cache-Control': 'no-store' } });
}
