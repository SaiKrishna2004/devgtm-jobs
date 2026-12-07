/**
 * Times the SQL feed in an in-memory Postgres (PGlite) loaded with the real live rows, optionally multiplied.
 *   npm run feed:profile [scale] [parts]
 * Prints p50/p95/max of feed() over the 20 real URLs (page 1, 5 rounds). With `parts`, also times each piece of feed() on its own.
 * PGlite is not Supabase: use it to compare before/after and 1x vs 10x, not as a latency promise.
 */
import { loadFeedDb } from "./feed-db";
import { parseFilters, toRpcFilters } from "../lib/jobs";
import { FEED_QUERIES } from "./feed-urls";

const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };

async function main() {
  const scale = Number(process.argv[2] ?? 1) || 1;
  const parts = process.argv[3] === "parts";
  const { db, jobs } = await loadFeedDb(scale);
  const n = (await db.query<{ n: number }>("select count(*)::int as n from public.live_jobs")).rows[0].n;
  console.log(`scale ${scale}x: ${n} live jobs (real: ${jobs.length})`);
  const ps = FEED_QUERIES.map((qs) => JSON.stringify(toRpcFilters(parseFilters(Object.fromEntries(new URLSearchParams(qs))))));
  const times: number[] = [];
  const per: Record<string, number[]> = {};
  for (let round = 0; round < 5; round++) for (let i = 0; i < ps.length; i++) {
    const t = performance.now();
    await db.query("select public.feed($1::jsonb)", [ps[i]]);
    const d = performance.now() - t;
    if (round > 0) { times.push(d); (per[FEED_QUERIES[i] || "(home)"] ??= []).push(d); }
  }
  console.log(`feed(): p50 ${pct(times, 50).toFixed(0)} ms  p95 ${pct(times, 95).toFixed(0)} ms  max ${Math.max(...times).toFixed(0)} ms  (${times.length} calls)`);
  if (parts) {
    for (const [q, v] of Object.entries(per).sort((a, b) => pct(b[1], 50) - pct(a[1], 50)).slice(0, 5)) console.log(`  slowest: ${pct(v, 50).toFixed(0)} ms  ?${q}`);
    const p = ps[0];
    const time = async (label: string, sql: string) => { const t = performance.now(); for (let i = 0; i < 5; i++) await db.query(sql, [p]); console.log(`  ${label.padEnd(34)} ${((performance.now() - t) / 5).toFixed(0)} ms`); };
    await time("feed_ordered (all cards in order)", "select count(*) from public.feed_ordered($1::jsonb)");
    await time("all facets (one pass)", "select public.feed_facets($1::jsonb)");
    await time("20 x feed_card + signals", "select count(public.feed_card(o.rep_id, o.locs, public.feed_signals(array(select company_id from public.live_jobs)))) from (select * from public.feed_ordered($1::jsonb) limit 20) o");
    await time("live_jobs view scan", "select count(*) from public.live_jobs where $1::jsonb is not null");
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
