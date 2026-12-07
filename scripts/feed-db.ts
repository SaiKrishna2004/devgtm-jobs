/**
 * Shared by feed-equivalence.ts and feed-profile.ts: the real live rows (read from production with the anon key, read-only) loaded into an
 * in-memory Postgres (PGlite) that has every migration applied. `scale` N > 1 adds N-1 synthetic copies of every company and its jobs
 * (new ids, slugs and domains; same titles, places and pay), which is how the 10x scale test is made. Nothing is written to Supabase.
 */
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { collapseNearDuplicates } from "../lib/near-duplicates";

const ROOT = join(process.cwd(), "supabase");
const JOB_COLS = "id, title, role_family, location, workplace, region, is_founding, years_min, seniority, countries, visa_sponsorship, salary_min, salary_max, salary_currency, salary_period, salary_basis, first_seen_at, posted_at, last_verified_at, dedupe_key, company_id, source, external_id";
const COMPANY_COLS = "id, slug, name, domain, website, logo_url, one_liner, category, github_org, docs_url, github_stars, opted_out";
type Rec = Record<string, unknown>;

export const sqlLit = (v: unknown) => (v == null ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : Array.isArray(v) ? `'{${v.map((x) => `"${String(x).replace(/(["\\])/g, "\\$1")}"`).join(",")}}'` : `'${String(v).replace(/'/g, "''")}'`);

async function readAll<T>(sb: any, table: string, cols: string, extra?: (q: any) => any): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select(cols).order("id").range(from, from + 999);
    if (extra) q = extra(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function loadFeedDb(scale = 1) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  if (!url || !key) throw new Error("Needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const companies = await readAll<Rec>(sb, "companies", COMPANY_COLS);
  const jobs = await readAll<Rec & { id: string; company_id: string }>(sb, "jobs", JOB_COLS, (q) => q.eq("status", "live"));
  const { data: fx } = await sb.from("fx_rates").select("currency, usd_per");

  const db = new PGlite();
  await db.exec(readFileSync(join(ROOT, "tests/00_local_stub.sql"), "utf8"));
  for (const m of readdirSync(join(ROOT, "migrations")).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort())
    await db.exec(readFileSync(join(ROOT, "migrations", m), "utf8").replace(/create extension if not exists pgcrypto;/gi, ""));
  await db.exec("set session_replication_role = replica"); // load real rows as they are: skip the write-time triggers (they guard NEW posts, not existing data)

  const ccols = ["id", "slug", "name", "domain", "website", "logo_url", "one_liner", "category", "github_org", "docs_url", "github_stars", "opted_out"];
  const jcols = ["id", "company_id", "source", "external_id", "title", "role_family", "seniority", "location", "workplace", "region", "is_founding", "years_min", "countries", "visa_sponsorship", "salary_min", "salary_max", "salary_currency", "salary_period", "salary_basis", "posted_at", "first_seen_at", "last_verified_at"];
  const allCompanies: Rec[] = [...companies];
  const allJobs: (Rec & { id: string; company_id: string })[] = [...jobs];
  for (let k = 1; k < scale; k++) {
    const idMap = new Map<string, string>();
    for (const c of companies) { const id = randomUUID(); idMap.set(c.id as string, id); allCompanies.push({ ...c, id, slug: `${c.slug}-x${k}`, domain: `x${k}.${c.domain}`, name: `${c.name} ${k}` }); }
    for (const j of jobs) allJobs.push({ ...j, id: randomUUID(), company_id: idMap.get(j.company_id)!, external_id: `${j.external_id}-x${k}` });
  }
  const collapsed = collapseNearDuplicates(allJobs as unknown as Parameters<typeof collapseNearDuplicates>[0]) as unknown as { id: string; dedupe_key: string }[];
  const cardKey = new Map(collapsed.map((r) => [r.id, r.dedupe_key]));

  const ins = (table: string, cols: string[], rows: string[]) => rows.length ? db.exec(`insert into public.${table} (${cols.join(",")}) values ${rows.join(",")}`) : Promise.resolve();
  const crow = allCompanies.map((c) => `(${ccols.map((k) => sqlLit(c[k])).join(",")}, 'ashby', true)`);
  for (let i = 0; i < crow.length; i += 200) await db.exec(`insert into public.companies (${ccols.join(",")}, ats, devtool_verified) values ${crow.slice(i, i + 200).join(",")}`);
  const jrow = allJobs.map((j) => { const ck = cardKey.get(j.id); return `(${jcols.map((k) => sqlLit(j[k])).join(",")}, ${ck && ck !== j.dedupe_key ? sqlLit(ck) : "null"}, 'live')`; });
  for (let i = 0; i < jrow.length; i += 200) await db.exec(`insert into public.jobs (${jcols.join(",")}, card_key, status) values ${jrow.slice(i, i + 200).join(",")}`);
  void ins;
  await db.exec("delete from public.fx_rates");
  for (const r of fx ?? []) await db.exec(`insert into public.fx_rates (currency, usd_per, rate_date) values (${sqlLit(r.currency)}, ${Number(r.usd_per)}, current_date)`);
  await db.exec("select public.refresh_pay_usd()"); // triggers are off for the bulk load, so fill the stored pay the way the post-ingest refresh does
  await db.exec("analyze");
  return { db, companies, jobs, fx: (fx ?? []) as { currency: string; usd_per: number | string }[] };
}
