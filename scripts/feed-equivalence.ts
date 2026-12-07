/**
 * Proves the Postgres feed (migration 0021) returns exactly what the old in-memory feed did.
 *   npm run feed:equiv
 *
 * Reads the REAL live rows from production with the anon key (read-only), loads them into an in-memory Postgres (PGlite) that has every
 * migration applied, then for each of the 20 real feed URLs and EVERY page of each: runs the retained JavaScript reference
 * (lib/feed-reference.ts) and the SQL `feed()` on the same rows and compares card ids in order, "+N more" rows, totals, page counts and
 * every facet count. Nothing is written to Supabase. Exit 1 on any difference.
 */
import { loadFeedDb } from "./feed-db";
import { computeFeed, referenceRows } from "../lib/feed-reference";
import { feedFromRpc, parseFilters, toRpcFilters, type Feed } from "../lib/jobs";
import { FEED_QUERIES } from "./feed-urls";

async function main() {
  console.log("Reading live rows from production (anon, read-only) into an in-memory Postgres...");
  const { db, companies, jobs, fx } = await loadFeedDb(1);
  console.log(`  ${companies.length} companies, ${jobs.length} live jobs, ${fx.length} fx rates`);

  // The row set the old code read: raw rows with their company joined (opted-out companies excluded, as RLS did).
  const byCo = new Map(companies.map((c) => [c.id as string, c]));
  const raw = jobs.filter((j) => !byCo.get(j.company_id)?.opted_out).map((j) => ({ ...j, company: byCo.get(j.company_id) })) as unknown as Parameters<typeof referenceRows>[0];
  const rows = referenceRows(raw, fx);

  const brief = (f: Feed) => ({
    items: f.items.map((i) => (i.kind === "job" ? `J:${i.card.id}` : `M:${i.company.id}:${i.count}`)),
    page: f.page, pages: f.pages, total: f.total, noPay: f.noPay, companyName: f.companyName,
    facets: Object.fromEntries(Object.entries(f.facets).map(([k, v]) => [k, Array.isArray(v) ? v.map((o) => `${o.value}=${o.count}`).sort().join("|") : v])),
  });
  const now = Date.now();
  let checks = 0, bad = 0;
  for (const qs of FEED_QUERIES) {
    const sp = Object.fromEntries(new URLSearchParams(qs));
    const base = parseFilters(sp);
    const first = computeFeed(rows, base, now);
    const wantPages = qs.includes("page=") ? [base.page] : Array.from({ length: first.pages }, (_, i) => i + 1);
    for (const page of wantPages) {
      const f = { ...base, page };
      const ref = brief(computeFeed(rows, f, now));
      const res = await db.query<{ feed: unknown }>("select public.feed($1::jsonb) as feed", [JSON.stringify(toRpcFilters(f))]);
      const got = brief(feedFromRpc(res.rows[0].feed as Parameters<typeof feedFromRpc>[0]));
      checks++;
      const a = JSON.stringify(ref), b = JSON.stringify(got);
      if (a !== b) {
        bad++;
        console.log(`  (bad) ?${qs} page ${page}`);
        for (const k of Object.keys(ref) as (keyof typeof ref)[]) if (JSON.stringify(ref[k]) !== JSON.stringify(got[k])) console.log(`     ${k}:\n       ref ${JSON.stringify(ref[k]).slice(0, 400)}\n       sql ${JSON.stringify(got[k]).slice(0, 400)}`);
      }
    }
    console.log(`  ok  ?${qs || "(home)"}  total=${first.total} pages=${first.pages}`);
  }
  console.log(`\n== ${checks} page comparisons over ${FEED_QUERIES.length} URLs: ${checks - bad} identical, ${bad} different`);
  process.exit(bad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
