/**
 * Proves the Postgres feed (migration 0021) returns exactly what the old in-memory feed did.
 *   npm run feed:equiv
 *
 * Reads the REAL live rows from production with the anon key (read-only), loads them into an in-memory Postgres (PGlite) that has every
 * migration applied, then for each of the 20 real feed URLs and EVERY page of each: runs the retained JavaScript reference
 * (lib/feed-reference.ts) and the SQL `feed()` on the same rows and compares card ids in order, "+N more" rows, totals, page counts and
 * every facet count. Nothing is written to Supabase. Exit 1 on any difference.
 */
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { collapseNearDuplicates } from "../lib/near-duplicates";
import { computeFeed, referenceRows } from "../lib/feed-reference";
import { feedFromRpc, parseFilters, toRpcFilters, type Feed } from "../lib/jobs";
import { FEED_QUERIES } from "./feed-urls";

const ROOT = join(process.cwd(), "supabase");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
if (!url || !key) { console.error("Needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local"); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });

const JOB_COLS = "id, title, role_family, location, workplace, region, is_founding, years_min, seniority, countries, visa_sponsorship, salary_min, salary_max, salary_currency, salary_period, salary_basis, first_seen_at, posted_at, last_verified_at, dedupe_key, company_id, source, external_id";
const COMPANY_COLS = "id, slug, name, domain, website, logo_url, one_liner, category, github_org, docs_url, github_stars, opted_out";

async function all<T>(table: string, cols: string, extra?: (q: any) => any): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select(cols).order("id" in {} ? "id" : "id").range(from, from + 999);
    if (extra) q = extra(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const sqlLit = (v: unknown) => (v == null ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : Array.isArray(v) ? `'{${v.map((x) => `"${String(x).replace(/(["\\])/g, "\\$1")}"`).join(",")}}'` : `'${String(v).replace(/'/g, "''")}'`);

async function main() {
  console.log("Reading live rows from production (anon, read-only)...");
  const companies = await all<Record<string, unknown>>("companies", COMPANY_COLS);
  const jobs = await all<Record<string, unknown> & { company_id: string }>("jobs", JOB_COLS, (q) => q.eq("status", "live"));
  const { data: fx } = await sb.from("fx_rates").select("currency, usd_per");
  console.log(`  ${companies.length} companies, ${jobs.length} live jobs, ${(fx ?? []).length} fx rates`);

  const db = new PGlite();
  const stub = readFileSync(join(ROOT, "tests/00_local_stub.sql"), "utf8");
  await db.exec(stub);
  for (const m of readdirSync(join(ROOT, "migrations")).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort())
    await db.exec(readFileSync(join(ROOT, "migrations", m), "utf8").replace(/create extension if not exists pgcrypto;/gi, ""));

  await db.exec("set session_replication_role = replica"); // load real rows as they are: skip the write-time triggers (they guard NEW posts, not existing data)
  for (const c of companies)
    await db.exec(`insert into public.companies (id, slug, name, domain, website, logo_url, one_liner, category, github_org, docs_url, github_stars, opted_out, ats, devtool_verified)
      values (${["id", "slug", "name", "domain", "website", "logo_url", "one_liner", "category", "github_org", "docs_url", "github_stars", "opted_out"].map((k) => sqlLit(c[k])).join(",")}, 'ashby', true)`);

  // card_key exactly as ingest computes it: the newest member's dedupe_key for a near-duplicate group.
  const collapsed = collapseNearDuplicates(jobs as unknown as Parameters<typeof collapseNearDuplicates>[0]) as unknown as { id: string; dedupe_key: string }[];
  const cardKey = new Map(collapsed.map((r) => [r.id, r.dedupe_key]));
  const jcols = ["id", "company_id", "source", "external_id", "title", "role_family", "seniority", "location", "workplace", "region", "is_founding", "years_min", "countries", "visa_sponsorship", "salary_min", "salary_max", "salary_currency", "salary_period", "salary_basis", "posted_at", "first_seen_at", "last_verified_at"];
  for (const j of jobs) {
    const ck = cardKey.get(j.id as string);
    await db.exec(`insert into public.jobs (${jcols.join(",")}, card_key, status) values (${jcols.map((k) => sqlLit(j[k])).join(",")}, ${ck && ck !== j.dedupe_key ? sqlLit(ck) : "null"}, 'live')`);
  }
  await db.exec("delete from public.fx_rates");
  for (const r of fx ?? []) await db.exec(`insert into public.fx_rates (currency, usd_per, rate_date) values (${sqlLit(r.currency)}, ${Number(r.usd_per)}, current_date)`);

  // The row set the old code read: raw rows with their company joined (opted-out companies excluded, as RLS did).
  const byCo = new Map(companies.map((c) => [c.id as string, c]));
  const raw = jobs.filter((j) => !byCo.get(j.company_id)?.opted_out).map((j) => ({ ...j, company: byCo.get(j.company_id) })) as unknown as Parameters<typeof referenceRows>[0];
  const rows = referenceRows(raw, (fx ?? []) as { currency: string; usd_per: number | string }[]);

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
