/**
 * Daily ingest (docs/SOURCING.md layers 2-4). Service role key, run locally or from GitHub Actions only.
 * Fetch each verified company's own ATS board -> keep GTM roles -> normalize -> upsert -> close vanished jobs.
 * A failed board fetch closes nothing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";
import { classifyTitle, type RoleFamily } from "../lib/classify";
import { audit, loadLive } from "./data-audit";
import { parseCountries } from "../lib/countries";
import { fetchFrankfurter } from "../lib/fx";
import { fetchLogo } from "../lib/logos";
import { samePay } from "../lib/pay";
import { extractFounding, extractRegion, extractSalary, extractVisa, extractWorkplace, extractYearsMin, type Salary } from "../lib/facts";
import { htmlToText, isAllowedApplyUrl, sanitizeJobHtml } from "../lib/sanitize";
import { fetchAshby } from "../lib/ats/ashby";
import { fetchGreenhouse, fetchGreenhousePay } from "../lib/ats/greenhouse";
import { fetchLever } from "../lib/ats/lever";
import { sleep } from "../lib/ats/http";
import type { RawJob } from "../lib/ats/types";

try {
  process.loadEnvFile(resolve(process.cwd(), ".env.local"));
} catch {
  /* in CI the variables come from the environment */
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const supabase = createClient<Database>(url, key, { auth: { persistSession: false } });

type JobInsert = Database["public"]["Tables"]["jobs"]["Insert"];
const FAMILIES: RoleFamily[] = ["sales", "solutions", "devrel", "marketing", "revops", "customer_success", "partnerships"];
const REOPEN_WINDOW_MS = 30 * 24 * 3600 * 1000;
const GAP_MS = 300;
const FORCE_PAY = process.env.FORCE_PAY === "1";

// Must match the generated jobs.dedupe_key column (0002_suppression.sql).
const dedupeKey = (companyId: string, title: string, workplace: string) =>
  `${companyId}:${title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}:${workplace}`;

const FETCHERS = { ashby: fetchAshby, greenhouse: fetchGreenhouse, lever: fetchLever } as const;
const REJECTED_LOG = process.env.REJECTED_LOG; // optional: dump every rejected title for auditing

/** Tell the site its cached feed is stale. Never fails the run: the cache expires on its own within an hour. */
async function refreshSite() {
  const site = process.env.SITE_URL?.replace(/\/+$/, "");
  const secret = process.env.REVALIDATE_SECRET;
  if (!site || !secret || !/^https?:\/\//.test(site)) {
    console.warn("WARN: SITE_URL or REVALIDATE_SECRET not set, skipping cache refresh (feed updates within 1 h)");
    return;
  }
  try {
    const res = await fetch(`${site}/api/revalidate`, { method: "POST", headers: { "x-revalidate-secret": secret }, signal: AbortSignal.timeout(10_000) });
    if (res.ok) console.log("Site cache refreshed");
    else console.warn(`WARN: cache refresh returned HTTP ${res.status} (feed updates within 1 h)`);
  } catch {
    console.warn("WARN: cache refresh failed (feed updates within 1 h)");
  }
}

async function main() {
  const { companies: verified } = JSON.parse(readFileSync("data/companies.verified.json", "utf8")) as {
    companies: { slug: string }[];
  };
  const verifiedSlugs = new Set(verified.map((c) => c.slug));

  const { data: dbCompanies, error: cErr } = await supabase
    .from("companies")
    .select("id, slug, domain, ats, ats_slug")
    .eq("devtool_verified", true)
    .eq("opted_out", false)
    .in("ats", ["ashby", "greenhouse", "lever"]);
  if (cErr) throw new Error(`companies query failed: ${cErr.message}`);
  let closedUnlisted = 0;
  const companies = (dbCompanies ?? []).filter((c) => verifiedSlugs.has(c.slug) && c.ats_slug);

  // Companies no longer verified (or opted out): their ATS jobs must not stay live.
  {
    const listed = new Set(companies.map((c) => c.id));
    const { data: allCo } = await supabase.from("companies").select("id");
    const unlisted = (allCo ?? []).map((c) => c.id).filter((id) => !listed.has(id));
    if (unlisted.length) {
      const { data: shut, error } = await supabase
        .from("jobs")
        .update({ status: "closed", closed_at: new Date().toISOString() })
        .in("company_id", unlisted)
        .neq("source", "direct")
        .eq("status", "live")
        .select("id");
      if (error) console.warn("  ! closing unlisted companies failed:", error.message);
      else if (shut?.length) console.log(`  closed ${shut.length} jobs from companies no longer verified`);
      closedUnlisted = shut?.length ?? 0;
    }
  }

  // Daily FX rates for the pay filter (frankfurter.app = ECB reference rates, no key). If the fetch fails we keep yesterday's rows.
  const fx = await fetchFrankfurter();
  if (fx) {
    const { error: fxErr } = await supabase.from("fx_rates").upsert(fx.rows.map((r) => ({ ...r, rate_date: fx.date, fetched_at: new Date().toISOString() })), { onConflict: "currency" });
    console.log(fxErr ? `WARN: fx_rates upsert failed: ${fxErr.message}` : `FX: ${fx.rows.length} rates for ${fx.date}`);
  } else console.warn("WARN: could not fetch FX rates; keeping the stored ones");

  const { data: run, error: rErr } = await supabase.from("ingest_runs").insert({}).select("id").single();
  if (rErr || !run) throw new Error(`ingest_runs insert failed: ${rErr?.message}`);

  const errors: { company: string; error: string }[] = [];
  const stats = { checked: 0, listings: 0, seen: 0, new: 0, closed: closedUnlisted,  rejectedUrl: 0, rejectedTitle: 0, payConflicts: 0 };
  const rejected: { company: string; title: string; url: string | null }[] = [];

  for (const [i, c] of companies.entries()) {
    if (i > 0) await sleep(GAP_MS);
    stats.checked++;
    const ats = c.ats as keyof typeof FETCHERS;
    let raw: RawJob[];
    try {
      raw = await FETCHERS[ats](c.ats_slug!);
    } catch (e) {
      errors.push({ company: c.slug, error: e instanceof Error ? e.message : "fetch failed" });
      console.warn(`  ! ${c.slug}: board fetch failed, nothing closed`);
      continue; // layer 4: a failed fetch never closes jobs
    }
    stats.listings += raw.length;

    // Existing non-direct rows for this company (any status) for first_seen_at and closing logic.
    const { data: existingRows, error: eErr } = await supabase
      .from("jobs")
      .select("id, external_id, status, first_seen_at, closed_at, dedupe_key, salary_min, salary_max, salary_currency, salary_period, salary_basis, source")
      .eq("company_id", c.id)
      .neq("source", "direct")
      .limit(5000);
    if (eErr) {
      errors.push({ company: c.slug, error: `existing query: ${eErr.message}` });
      continue;
    }
    const existing = new Map((existingRows ?? []).filter((r) => r.source === ats).map((r) => [r.external_id, r]));
    const closedByKey = new Map<string, string>(); // dedupe_key -> first_seen_at of a recently closed copy
    for (const r of existingRows ?? []) {
      if (r.status === "closed" && r.closed_at && Date.now() - Date.parse(r.closed_at) < REOPEN_WINDOW_MS && r.dedupe_key) {
        closedByKey.set(r.dedupe_key, r.first_seen_at);
      }
    }

    const now = new Date().toISOString();
    const rows = new Map<string, JobInsert>();
    for (const j of raw) {
      const cls = classifyTitle(j.title);
      if (!cls) {
        stats.rejectedTitle++;
        rejected.push({ company: c.slug, title: j.title, url: j.apply_url });
        continue;
      }
      if (!isAllowedApplyUrl(j.apply_url, c.domain)) {
        stats.rejectedUrl++;
        continue;
      }
      const prev = existing.get(j.external_id);
      if (prev && (prev.status === "rejected" || prev.status === "pending")) continue; // admin decision stands

      const html = sanitizeJobHtml(j.description_html);
      const text = htmlToText(html);
      // Pay: the ATS's structured figure wins (already vetted in the mapper). Greenhouse needs one extra request per job;
      // a job that already has a stored figure keeps it unless FORCE_PAY=1 (used after a pay-rule change to re-vet everything).
      let salary: Salary | null = j.salary;
      if (!salary && ats === "greenhouse") {
        if (prev?.salary_min && prev.salary_max && prev.salary_currency && prev.salary_period && !FORCE_PAY) {
          salary = { min: prev.salary_min, max: prev.salary_max, currency: prev.salary_currency, period: prev.salary_period as Salary["period"], basis: (prev.salary_basis as Salary["basis"]) ?? null };
        } else {
          await sleep(GAP_MS);
          try {
            salary = await fetchGreenhousePay(c.ats_slug!, j.external_id);
          } catch {
            /* pay is optional; keep going */
          }
        }
      }
      // The description may state pay too. If it disagrees with the ATS figure we do not know which is right: show none.
      const textPay = extractSalary(text, j.location);
      if (salary && textPay && !samePay(salary, textPay)) {
        stats.payConflicts++;
        salary = null;
      } else {
        salary ??= textPay;
      }

      const workplace = extractWorkplace(j.location, j.workplace_hint, text);
      const key = dedupeKey(c.id, j.title, workplace);
      rows.set(j.external_id, {
        company_id: c.id,
        source: ats,
        external_id: j.external_id,
        title: j.title.slice(0, 300),
        role_family: cls.family,
        seniority: cls.seniority,
        location: j.location,
        countries: parseCountries(j.location),
        workplace,
        region: extractRegion(j.location, text),
        is_founding: extractFounding(j.title, text),
        years_min: extractYearsMin(text),
        visa_sponsorship: extractVisa(text),
        salary_min: salary?.min ?? null,
        salary_max: salary?.max ?? null,
        salary_currency: salary?.currency ?? null,
        salary_period: salary?.period ?? null,
        salary_basis: salary?.basis ?? null,
        description_html: html,
        apply_url: j.apply_url,
        posted_at: j.posted_at,
        first_seen_at: prev?.first_seen_at ?? closedByKey.get(key) ?? now,
        last_seen_at: now,
        last_verified_at: now,
        closed_at: null,
        status: "live",
      });
    }

    const list = [...rows.values()];
    stats.seen += list.length;
    stats.new += list.filter((r) => !existing.has(r.external_id)).length;
    if (list.length) {
      const { error } = await supabase.from("jobs").upsert(list, { onConflict: "source,external_id" });
      if (error) {
        errors.push({ company: c.slug, error: `upsert: ${error.message}` });
        continue; // do not close anything if we could not write
      }
    }
    // Close live jobs that are no longer on a board we fetched successfully.
    const gone = [...existing.values()].filter((r) => r.status === "live" && !rows.has(r.external_id)).map((r) => r.id);
    if (gone.length) {
      const { error } = await supabase.from("jobs").update({ status: "closed", closed_at: now }).in("id", gone);
      if (error) errors.push({ company: c.slug, error: `close: ${error.message}` });
      else stats.closed += gone.length;
    }
    console.log(`  ${c.slug.padEnd(18)} ${ats.padEnd(10)} listings ${String(raw.length).padStart(3)}  kept ${String(list.length).padStart(3)}`);
  }

  if (REJECTED_LOG) writeFileSync(REJECTED_LOG, rejected.map((r) => `${r.company}\t${r.title}\t${r.url ?? ""}`).join("\n"));

  // The 180-day purge deletes application rows in the database; resume FILES live in Storage, so delete those first (privacy page promise).
  try {
    const cutoff = new Date(Date.now() - 180 * 24 * 3600e3).toISOString();
    const { data: old } = await supabase.from("applications").select("resume_path").lt("created_at", cutoff).not("resume_path", "is", null).limit(1000);
    const paths = (old ?? []).map((a) => a.resume_path as string);
    for (let i = 0; i < paths.length; i += 100) await supabase.storage.from("resumes").remove(paths.slice(i, i + 100));
    if (paths.length) console.log(`Purge: removed ${paths.length} resume file(s) older than 180 days`);
  } catch (e) {
    errors.push({ company: "-", error: `resume purge: ${e instanceof Error ? e.message : "failed"}` });
  }
  const { error: purgeErr } = await supabase.rpc("purge_old_data");
  if (purgeErr) errors.push({ company: "-", error: `purge_old_data: ${purgeErr.message}` });

  const failedBoards = errors.filter((e) => e.company !== "-").length;
  await supabase
    .from("ingest_runs")
    .update({
      finished_at: new Date().toISOString(),
      companies_checked: stats.checked,
      jobs_listed: stats.listings,
      jobs_seen: stats.seen,
      jobs_new: stats.new,
      jobs_closed: stats.closed,
      errors,
    })
    .eq("id", run.id);

  writeFileSync(
    "data/last-run.json",
    JSON.stringify({ finished_at: new Date().toISOString(), ...stats, errors: errors.length }, null, 2) + "\n",
  );

  await refreshSite();

  console.log(`\nRun ${run.id}: ${stats.checked} boards, ${stats.listings} listings, kept ${stats.seen} GTM (${stats.new} new), closed ${stats.closed}`);
  console.log(`Rejected: ${stats.rejectedTitle} by title classifier, ${stats.rejectedUrl} by apply-URL check. Errors: ${errors.length}. Pay dropped because the ATS and the description disagree: ${stats.payConflicts}`);

  console.log("\nLive jobs per role family:");
  let total = 0;
  for (const f of FAMILIES) {
    const { count } = await supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "live").eq("role_family", f);
    total += count ?? 0;
    console.log(`  ${f.padEnd(18)} ${count ?? 0}`);
  }
  console.log(`  ${"total".padEnd(18)} ${total}`);

  const live = () => supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "live");
  const [{ count: visaYes }, { count: visaNo }, { count: salaryN }, { count: foundingN }, { count: yearsN }, { count: regionN }] = await Promise.all([
    live().eq("visa_sponsorship", true), live().eq("visa_sponsorship", false), live().not("salary_min", "is", null),
    live().eq("is_founding", true), live().not("years_min", "is", null), live().not("region", "is", null),
  ]);
  console.log(`\nFact coverage of ${total} live jobs: salary ${salaryN}, years_min ${yearsN}, region ${regionN}, founding ${foundingN}, visa ${visaYes} yes / ${visaNo} no`);

  // How lopsided is the board? Live jobs per company, paged past the 1000-row API cap.
  const perCompany = new Map<string, number>();
  for (let from = 0; ; from += 1000) {
    const { data } = await supabase.from("jobs").select("companies(name)").eq("status", "live").order("id").range(from, from + 999);
    for (const r of data ?? []) {
      const n = (r.companies as unknown as { name: string } | null)?.name ?? "?";
      perCompany.set(n, (perCompany.get(n) ?? 0) + 1);
    }
    if ((data?.length ?? 0) < 1000) break;
  }
  const top = [...perCompany.entries()].sort((a, b) => b[1] - a[1]);
  console.log(`Top companies by live jobs (of ${perCompany.size} with any):`);
  for (const [n, k] of top.slice(0, 5)) console.log(`  ${n.padEnd(14)} ${String(k).padStart(4)}  ${((100 * k) / total).toFixed(1)}%`);
  console.log(`  top 5 together ${((100 * top.slice(0, 5).reduce((a, [, k]) => a + k, 0)) / total).toFixed(1)}%`);

  // Logos: fetched once per company from its own domain and stored in our public bucket, so visitors never call a third party.
  try {
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/logos/`;
    const { data: cos } = await supabase.from("companies").select("id, slug, domain, logo_url");
    let cached = 0, missing = 0;
    for (const co of cos ?? []) {
      if (co.logo_url?.startsWith(base) && process.env.FORCE_LOGOS !== "1") continue;
      await sleep(GAP_MS);
      const logo = await fetchLogo(co.domain);
      if (!logo) { missing++; if (co.logo_url && !co.logo_url.startsWith(base)) await supabase.from("companies").update({ logo_url: null }).eq("id", co.id); continue; }
      const path = `${co.slug}.${logo.ext}`;
      const up = await supabase.storage.from("logos").upload(path, logo.bytes, { contentType: logo.mime, upsert: true });
      if (up.error) { missing++; continue; }
      await supabase.from("companies").update({ logo_url: `${base}${path}?v=${new Date().toISOString().slice(0, 10)}` }).eq("id", co.id);
      cached++;
    }
    console.log(`Logos: ${cached} cached, ${missing} without one (initials are shown)`);
  } catch (e) {
    console.warn("WARN: logo cache failed:", e instanceof Error ? e.message : e);
  }

  try {
    console.log("\n" + audit(await loadLive(supabase)).summary);
  } catch (e) {
    console.warn("WARN: data audit failed:", e instanceof Error ? e.message : e);
  }

  if (total === 0) {
    console.error("HEALTH: 0 live jobs");
    process.exit(1);
  }
  if (stats.checked && failedBoards / stats.checked > 0.3) {
    console.error(`HEALTH: ${failedBoards}/${stats.checked} boards failed (>30%)`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("Ingest crashed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
