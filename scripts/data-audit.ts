/**
 * Data audit (FIX_QUEUE 23). Read-only against the live jobs in Supabase. Prints what looks wrong so it can be
 * checked daily: salary outliers per currency and role family, jobs with no usable location, near-duplicates,
 * and the classifier's weakest decisions.   npm run audit:data
 * The one-line `summary` is also printed at the end of every ingest.
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { classifyDetail } from "../lib/classify";
import { nearDuplicateGroups } from "../lib/near-duplicates";
import { splitLocations } from "../lib/format";

type Job = {
  id: string; title: string; role_family: string; location: string | null; workplace: string; company_id: string; posted_at: string | null; first_seen_at: string; dedupe_key: string;
  salary_min: number | null; salary_max: number | null; salary_currency: string | null; salary_period: string | null; salary_basis: string | null; countries: string[]; companies: { name: string } | null;
};

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))];

export type Audit = {
  live: number;
  salaryJobs: number;
  salaryOutliers: { job: Job; side: "low" | "high"; bound: number; group: string }[];
  noLocation: Job[];
  nearDuplicates: Job[][];
  weakTitles: { job: Job; matched: string; family: string }[];
  summary: string;
};

export async function loadLive(sb: SupabaseClient): Promise<Job[]> {
  const out: Job[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb
      .from("jobs")
      .select("id, title, role_family, location, workplace, company_id, posted_at, first_seen_at, dedupe_key, salary_min, salary_max, salary_currency, salary_period, salary_basis, countries, companies(name)")
      .eq("status", "live").order("id").range(from, from + 999);
    if (error) throw new Error(`audit read failed: ${error.message}`);
    out.push(...((data ?? []) as unknown as Job[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

export function audit(jobs: Job[]): Audit {
  // 1. Salary outliers: yearly pay only, grouped by currency + role family, outside p5..p95 of the group's midpoint.
  const groups = new Map<string, Job[]>();
  let salaryJobs = 0;
  for (const j of jobs) {
    if (j.salary_min == null || !j.salary_currency) continue;
    salaryJobs++;
    if (j.salary_period !== "year") continue;
    const k = `${j.salary_currency} ${j.salary_basis ?? "unlabelled"} ${j.role_family}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(j);
  }
  const mid = (j: Job) => ((j.salary_min ?? 0) + (j.salary_max ?? j.salary_min ?? 0)) / 2;
  const salaryOutliers: Audit["salaryOutliers"] = [];
  for (const [k, g] of groups) {
    if (g.length < 8) continue; // too few to say what is unusual
    const v = g.map(mid).sort((a, b) => a - b);
    const lo = percentile(v, 0.05), hi = percentile(v, 0.95);
    for (const j of g) {
      if (mid(j) < lo) salaryOutliers.push({ job: j, side: "low", bound: lo, group: k });
      else if (mid(j) > hi) salaryOutliers.push({ job: j, side: "high", bound: hi, group: k });
    }
  }
  // 2. No usable location: empty, or only a generic word.
  const GENERIC = /^(distributed|remote|hybrid|anywhere|n\/a|-)$/i;
  const noLocation = jobs.filter((j) => { const p = splitLocations(j.location); return p.length === 0 || p.every((x) => GENERIC.test(x)); });
  // 3. Near-duplicates (same company + normalized title + shared city, any workplace).
  const nearDuplicates = nearDuplicateGroups(jobs);
  // 4. Weakest classifier decisions.
  const weakTitles: Audit["weakTitles"] = [];
  for (const j of jobs) {
    const d = classifyDetail(j.title);
    if (d?.weak) weakTitles.push({ job: j, matched: d.matched, family: j.role_family });
  }
  const dupCards = nearDuplicates.reduce((n, g) => n + g.length - 1, 0);
  return {
    live: jobs.length, salaryJobs, salaryOutliers, noLocation, nearDuplicates, weakTitles,
    summary: `Data audit of ${jobs.length} live jobs: ${salaryJobs} with salary (${salaryOutliers.length} outside p5-p95), ${noLocation.length} without a usable location, ${nearDuplicates.length} near-duplicate groups (${dupCards} extra cards), ${weakTitles.length} low-confidence titles. Pay basis: ${jobs.filter((j) => j.salary_min != null && j.salary_basis === "base").length} base, ${jobs.filter((j) => j.salary_min != null && j.salary_basis === "ote").length} OTE, ${jobs.filter((j) => j.salary_min != null && !j.salary_basis).length} unlabelled. Countries: ${jobs.filter((j) => j.countries?.length).length} of ${jobs.length} jobs have one (${jobs.filter((j) => j.countries?.includes("Anywhere")).length} anywhere).`,
  };
}

const co = (j: Job) => j.companies?.name ?? "?";
const pay = (j: Job) => `${j.salary_currency} ${j.salary_min}-${j.salary_max}/${j.salary_period}${j.salary_basis ? ` ${j.salary_basis}` : ""}`;

async function main() {
  try { process.loadEnvFile(resolve(process.cwd(), ".env.local")); } catch { /* CI */ }
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const a = audit(await loadLive(sb));
  const full = process.argv.includes("--full");
  console.log(a.summary + "\n");

  console.log(`SALARY OUTLIERS (yearly, below p5 / above p95 per currency + basis + family): ${a.salaryOutliers.length}`);
  for (const o of a.salaryOutliers.sort((x, y) => x.group.localeCompare(y.group))) console.log(`  ${o.side.padEnd(4)} ${o.group.padEnd(24)} ${co(o.job).padEnd(14)} ${o.job.title.slice(0, 48).padEnd(48)} ${pay(o.job)}  (${o.side === "low" ? "p5" : "p95"} ${Math.round(o.bound)})`);

  console.log(`\nNO USABLE LOCATION: ${a.noLocation.length}`);
  const byCo = new Map<string, number>();
  for (const j of a.noLocation) byCo.set(co(j), (byCo.get(co(j)) ?? 0) + 1);
  console.log("  by company: " + [...byCo.entries()].sort((x, y) => y[1] - x[1]).map(([n, k]) => `${n} ${k}`).join(", "));
  if (full) for (const j of a.noLocation) console.log(`  ${co(j).padEnd(14)} ${j.title.slice(0, 60)}  [${j.location ?? "null"}]`);

  console.log(`\nNEAR-DUPLICATES (same company + title + city, different workplace/key): ${a.nearDuplicates.length} groups`);
  for (const g of a.nearDuplicates) console.log(`  ${co(g[0]).padEnd(14)} ${g[0].title.slice(0, 50).padEnd(50)} ${g.map((r) => `${r.workplace}${r.posted_at ? " " + r.posted_at.slice(0, 10) : ""}`).join(" | ")}`);

  console.log(`\nLOW-CONFIDENCE TITLES (decided by a generic keyword, or Analyst/Operations/Systems/Strategy/Enablement/Program/Data/Assistant/Specialist in the title): ${a.weakTitles.length}`);
  for (const w of a.weakTitles.sort((x, y) => x.job.title.localeCompare(y.job.title))) console.log(`  ${w.family.padEnd(17)} ${co(w.job).padEnd(14)} ${w.job.title.slice(0, 70)}  <- "${w.matched}"`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
