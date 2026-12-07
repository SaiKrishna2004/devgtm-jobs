/**
 * Read-only measurements for docs/SCALING.md. Writes nothing to the database.
 *   npx tsx scripts/measure-scale.ts boards   per-board fetch time and size, sequential as ingest does it (+ the 300 ms gap)
 *   npx tsx scripts/measure-scale.ts feed     the size of the cached feed object (bytes) and the query time to build it
 * Feed response time over HTTP is measured with curl (see docs/SCALING.md).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { fetchAshby } from "../lib/ats/ashby";
import { fetchGreenhouse } from "../lib/ats/greenhouse";
import { fetchLever } from "../lib/ats/lever";
import { fetchGreenhousePay } from "../lib/ats/greenhouse";
import { fetchLogo } from "../lib/logos";
import { FEED_QUERIES } from "./feed-urls";

try { process.loadEnvFile(resolve(process.cwd(), ".env.local")); } catch { /* env may be set already */ }
const FETCHERS = { ashby: fetchAshby, greenhouse: fetchGreenhouse, lever: fetchLever } as const;
const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];

async function boards() {
  const { companies } = JSON.parse(readFileSync("data/companies.verified.json", "utf8")) as { companies: { slug: string; ats: keyof typeof FETCHERS; ats_slug: string }[] };
  const rows: { slug: string; ats: string; ms: number; jobs: number; ok: boolean }[] = [];
  const t0 = Date.now();
  for (const [i, c] of companies.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 300)); // the same gap ingest sleeps between boards
    const t = Date.now();
    let jobs = 0, ok = true;
    try { jobs = (await FETCHERS[c.ats](c.ats_slug)).length; } catch { ok = false; }
    rows.push({ slug: c.slug, ats: c.ats, ms: Date.now() - t, jobs, ok });
  }
  const total = Date.now() - t0;
  const ms = rows.map((r) => r.ms);
  console.log(JSON.stringify({ boards: rows.length, failed: rows.filter((r) => !r.ok).length, total_s: +(total / 1000).toFixed(1), fetch_only_s: +(ms.reduce((a, b) => a + b, 0) / 1000).toFixed(1),
    per_board_ms: { mean: Math.round(ms.reduce((a, b) => a + b, 0) / ms.length), median: pct(ms, 50), p90: pct(ms, 90), max: Math.max(...ms) },
    by_ats: Object.fromEntries(["ashby", "greenhouse", "lever"].map((a) => { const m = rows.filter((r) => r.ats === a); return [a, { boards: m.length, mean_ms: Math.round(m.reduce((s, r) => s + r.ms, 0) / Math.max(1, m.length)), listings: m.reduce((s, r) => s + r.jobs, 0) }]; })),
    slowest: [...rows].sort((a, b) => b.ms - a.ms).slice(0, 5).map((r) => `${r.slug} (${r.ats}) ${r.ms} ms, ${r.jobs} listings`) }, null, 2));
}

async function feed() {
  // The same query lib/jobs.ts getLiveJobs runs (columns read from that file, so this cannot drift), then JSON, which is what unstable_cache stores.
  const src = readFileSync("lib/jobs.ts", "utf8");
  const grab = (name: string) => { const m = src.match(new RegExp(`const ${name} =\\s*\\n?\\s*"([^"]+)"`)); if (!m) throw new Error(`cannot find ${name}`); return m[1]; };
  const COMPANY_COLS = grab("COMPANY_COLS"), JOB_COLS = grab("JOB_COLS");
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const t = Date.now();
  const out: Record<string, unknown>[] = [];
  let pages = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("jobs").select(`${JOB_COLS}, company:companies!inner(${COMPANY_COLS})`).eq("status", "live").eq("company.opted_out", false).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    pages++;
    for (const r of data ?? []) out.push({ ...(r as object), pay_usd: 123456, pay_converted: false, company: { ...(r as unknown as { company: object }).company, open_roles: 12, added_30d: 3 } });
    if (!data || data.length < 1000) break;
  }
  const ms = Date.now() - t;
  const bytes = Buffer.byteLength(JSON.stringify(out));
  console.log(JSON.stringify({ rows: out.length, pages, query_ms: ms, cached_object_bytes: bytes, bytes_per_row: Math.round(bytes / out.length), note: "before near-duplicate collapse (which removes about 0.4%); pay_usd and company signals are filled with typical-length values" }, null, 2));
}

/** Where the rest of a run goes: the logo refresh (per company, every run) and Greenhouse pay lookups (per job without a stored salary). */
async function phases() {
  const { companies } = JSON.parse(readFileSync("data/companies.verified.json", "utf8")) as { companies: { slug: string; domain: string; ats: string; ats_slug: string }[] };
  const t = Date.now();
  let got = 0;
  for (const c of companies) { await new Promise((r) => setTimeout(r, 300)); if (await fetchLogo(c.domain)) got++; }
  const logos_s = (Date.now() - t) / 1000;

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data: gh } = await sb.from("jobs").select("external_id, salary_min, company:companies!inner(slug, ats, ats_slug)").eq("status", "live").eq("company.ats", "greenhouse").limit(5000);
  const rows = (gh ?? []) as unknown as { external_id: string; salary_min: number | null; company: { slug: string; ats_slug: string } }[];
  const noPay = rows.filter((r) => r.salary_min == null);
  const sample = noPay.slice(0, 12);
  const lat: number[] = [];
  for (const r of sample) { const a = Date.now(); try { await fetchGreenhousePay(r.company.ats_slug, r.external_id); } catch { /* optional in ingest too */ } lat.push(Date.now() - a); }
  const mean = lat.reduce((a, b) => a + b, 0) / Math.max(1, lat.length);
  console.log(JSON.stringify({
    logo_refresh: { companies: companies.length, logos_found: got, fetch_s_with_300ms_gap: +logos_s.toFixed(1), note: "excludes the storage upload and the companies update that follow each logo" },
    greenhouse_pay: { live_greenhouse_jobs: rows.length, without_stored_salary: noPay.length, sampled: lat.length, mean_request_ms: Math.round(mean), est_seconds_per_run: Math.round((noPay.length * (mean + 300)) / 1000), note: "ingest re-requests pay for every Greenhouse job that has no stored figure, each run" },
  }, null, 2));
}

/** Feed response time over HTTP: every URL in FEED_QUERIES, `rounds` times each, p50/p95 of time to first byte and of the full response. */
async function http() {
  const base = (process.argv[3] ?? "https://devgtm-jobs.vercel.app").replace(/\/+$/, "");
  const rounds = Number(process.argv[4] ?? 3);
  const ttfb: number[] = [], total: number[] = [];
  let bytes = 0, n = 0;
  for (let r = 0; r < rounds; r++) for (const q of FEED_QUERIES) {
    const t = performance.now();
    const res = await fetch(`${base}/?${new URLSearchParams(q).toString()}`, { headers: { "cache-control": "no-cache" } });
    const first = performance.now() - t;
    const body = await res.arrayBuffer();
    ttfb.push(first); total.push(performance.now() - t); bytes += body.byteLength; n++;
    if (!res.ok) throw new Error(`${q}: HTTP ${res.status}`);
  }
  const r0 = (x: number) => Math.round(x);
  console.log(JSON.stringify({ base, requests: n, ttfb_ms: { p50: r0(pct(ttfb, 50)), p95: r0(pct(ttfb, 95)), max: r0(Math.max(...ttfb)) }, total_ms: { p50: r0(pct(total, 50)), p95: r0(pct(total, 95)), max: r0(Math.max(...total)) }, mean_kb: Math.round(bytes / n / 1024) }, null, 2));
}

const which = process.argv[2];
(which === "boards" ? boards() : which === "feed" ? feed() : which === "phases" ? phases() : which === "http" ? http() : Promise.reject(new Error("usage: measure-scale.ts boards|feed|phases|http [baseUrl] [rounds]"))).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
