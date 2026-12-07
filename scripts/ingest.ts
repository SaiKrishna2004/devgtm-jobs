/**
 * Daily ingest (docs/SOURCING.md layers 2-4). Service role key, run locally or from GitHub Actions only.
 * Fetch each verified company's own ATS board -> keep GTM roles -> normalize -> upsert -> close vanished jobs.
 * A failed board fetch closes nothing.
 */
import { refineLocation } from "../lib/location-hint";
import { fetchSmartRecruiters } from "../lib/ats/smartrecruiters";
import { fetchRecruitee } from "../lib/ats/recruitee";
import { collapseNearDuplicates } from "../lib/near-duplicates";
import { warmPaths } from "../lib/warm-urls";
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
import { PayBudget, boardHash, jittered, jobHash, logoDue, mapPool, payPlan, type PayPlan } from "../lib/ingest-plan";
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
const POOL_SIZE = 6; // companies in flight; lib/ats/http.ts also caps requests at 6 at once and 2 per ATS host
const FORCE_PAY = process.env.FORCE_PAY === "1";

// Must match the generated jobs.dedupe_key column (0002_suppression.sql).
const dedupeKey = (companyId: string, title: string, workplace: string) =>
  `${companyId}:${title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}:${workplace}`;

const FETCHERS = { ashby: fetchAshby, greenhouse: fetchGreenhouse, lever: fetchLever, smartrecruiters: fetchSmartRecruiters, recruitee: fetchRecruitee } as const;
const REJECTED_LOG = process.env.REJECTED_LOG; // optional: dump every rejected title for auditing

/** Visit the top feed pages so the first real visitor finds them cached (a cold page costs one database call, about 0.3 to 1 s). Never fails the run. */
async function warmSite(site: string) {
  try {
    const { data } = await supabase.rpc("feed", { p: { page: 1, page_size: 1, cap: 1 } });
    const countries = ((data as { facets?: { country?: Record<string, number> } } | null)?.facets?.country) ?? {};
    const paths = warmPaths(countries);
    const t = Date.now();
    let ok = 0;
    for (let i = 0; i < paths.length; i += 4)
      await Promise.all(paths.slice(i, i + 4).map(async (p) => { try { const r = await fetch(`${site}${p}`, { signal: AbortSignal.timeout(20_000) }); await r.arrayBuffer(); if (r.ok) ok++; } catch { /* a missed warm-up costs one cold page, nothing else */ } }));
    console.log(`Warmed ${ok}/${paths.length} feed pages in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  } catch { console.warn("WARN: cache warm-up failed (pages warm on first visit)"); }
}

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
    if (res.ok) { console.log("Site cache refreshed"); await warmSite(site); }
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
    .in("ats", ["ashby", "greenhouse", "lever", "smartrecruiters", "recruitee"]);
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

  // What we knew about each board last time (hash, failures). A missing table means migration 0020 is not applied yet: stop, do not half-run.
  const { data: bsRows, error: bsErr } = await supabase.from("board_state").select("*");
  if (bsErr) throw new Error(`board_state read failed (is migration 0020 applied?): ${bsErr.message}`);
  const prevState = new Map((bsRows ?? []).map((r) => [r.company_id, r]));
  type NextState = { company_id: string; content_hash?: string | null; listing_count?: number; kept_count?: number; rejected_title?: number; rejected_url?: number; last_checked_at: string; last_changed_at?: string; last_ok_at?: string; consecutive_failures: number; last_error: string | null; last_duration_ms: number };
  const nextState: NextState[] = [];
  const payBudget = new PayBudget();
  const pay = { new: 0, recheck: 0, deferred: 0, stamped: 0 };
  // Jobs whose pay lookup is still owed (over budget, or the lookup failed). A board with any is NOT remembered as unchanged, or its remaining jobs would never be visited.
  const owed = new Map<string, number>();
  const boards = { unchanged: 0, changed: 0, failed: 0, jobsSkipped: 0, jobsProcessed: 0 };
  const FORCE_ALL = process.env.FORCE_ALL === "1";
  const t0 = Date.now();

  async function processCompany(c: (typeof companies)[number]) {
    const started = Date.now();
    stats.checked++;
    const ats = c.ats as keyof typeof FETCHERS;
    const prevBoard = prevState.get(c.id);
    const fail = (message: string) => {
      boards.failed++;
      nextState.push({ company_id: c.id, last_checked_at: new Date().toISOString(), consecutive_failures: (prevBoard?.consecutive_failures ?? 0) + 1, last_error: message.slice(0, 300), last_duration_ms: Date.now() - started });
    };
    let raw: RawJob[];
    try {
      raw = await FETCHERS[ats](c.ats_slug!);
    } catch (e) {
      const message = e instanceof Error ? e.message : "fetch failed";
      errors.push({ company: c.slug, error: message });
      console.warn(`  ! ${c.slug}: board fetch failed, nothing closed`);
      fail(message);
      return; // layer 4: a failed fetch never closes jobs
    }
    stats.listings += raw.length;
    const hash = boardHash({ domain: c.domain, ats, ats_slug: c.ats_slug! }, raw);
    const checkedAt = new Date().toISOString();

    // Unchanged board: nothing to classify, sanitize, look up or write. Only say "we looked, they are still there".
    if (!FORCE_ALL && prevBoard?.content_hash === hash) {
      const { count, error } = await supabase.from("jobs").update({ last_seen_at: checkedAt, last_verified_at: checkedAt }, { count: "exact" }).eq("company_id", c.id).neq("source", "direct").eq("status", "live");
      if (!error) {
        boards.unchanged++;
        stats.seen += count ?? 0;
        const kept = await supabase.from("board_state").select("kept_count, rejected_title, rejected_url").eq("company_id", c.id).maybeSingle();
        stats.rejectedTitle += kept.data?.rejected_title ?? 0;
        stats.rejectedUrl += kept.data?.rejected_url ?? 0;
        nextState.push({ company_id: c.id, last_checked_at: checkedAt, last_ok_at: checkedAt, consecutive_failures: 0, last_error: null, last_duration_ms: Date.now() - started });
        console.log(`  ${c.slug.padEnd(18)} ${ats.padEnd(10)} listings ${String(raw.length).padStart(3)}  unchanged, ${count ?? 0} stamped`);
        return;
      }
      console.warn(`  ! ${c.slug}: stamping failed (${error.message}), processing in full`); // fall through to the full path
    }
    boards.changed++;

    // Existing non-direct rows for this company (any status) for first_seen_at and closing logic.
    const { data: existingRows, error: eErr } = await supabase
      .from("jobs")
      .select("id, external_id, status, first_seen_at, closed_at, dedupe_key, salary_min, salary_max, salary_currency, salary_period, salary_basis, source, content_hash, pay_checked_at")
      .eq("company_id", c.id)
      .neq("source", "direct")
      .limit(5000);
    if (eErr) {
      errors.push({ company: c.slug, error: `existing query: ${eErr.message}` });
      fail(`existing query: ${eErr.message}`);
      return;
    }
    const existing = new Map((existingRows ?? []).filter((r) => r.source === ats).map((r) => [r.external_id, r]));
    const closedByKey = new Map<string, string>(); // dedupe_key -> first_seen_at of a recently closed copy
    for (const r of existingRows ?? []) {
      if (r.status === "closed" && r.closed_at && Date.now() - Date.parse(r.closed_at) < REOPEN_WINDOW_MS && r.dedupe_key) {
        closedByKey.set(r.dedupe_key, r.first_seen_at);
      }
    }

    const now = new Date().toISOString();
    const nowMs = Date.now();
    const rows = new Map<string, JobInsert>();
    const stampIds: string[] = [];          // unchanged jobs on a changed board: not re-processed, only stamped
    const seenExternal = new Set<string>(); // every job still on the board and kept, processed or stamped
    let rejTitle = 0, rejUrl = 0;
    for (const j of raw) {
      const cls = classifyTitle(j.title);
      if (!cls) {
        stats.rejectedTitle++; rejTitle++;
        rejected.push({ company: c.slug, title: j.title, url: j.apply_url });
        continue;
      }
      if (!isAllowedApplyUrl(j.apply_url, c.domain)) {
        stats.rejectedUrl++; rejUrl++;
        continue;
      }
      const loc = refineLocation(j.location, j.title);   // a bare "Remote" takes the place the title names
      const prev = existing.get(j.external_id);
      if (prev && (prev.status === "rejected" || prev.status === "pending")) continue; // admin decision stands
      const h = jobHash(j);
      const hashChanged = prev?.content_hash != null && prev.content_hash !== h;
      const hasPay = !!(prev?.salary_min && prev.salary_max && prev.salary_currency && prev.salary_period);
      const plan: PayPlan = ats === "greenhouse" ? payPlan({ isNew: !prev, hashChanged, hasPay, payCheckedAt: prev?.pay_checked_at ?? null, now: nowMs, force: FORCE_PAY || FORCE_ALL }) : "keep";

      // Same content as last time, still live, nothing to look up: do not recompute or rewrite the row.
      if (!FORCE_ALL && prev && prev.status === "live" && prev.content_hash === h && (plan === "keep")) {
        stampIds.push(prev.id);
        seenExternal.add(j.external_id);
        boards.jobsSkipped++;
        continue;
      }
      boards.jobsProcessed++;

      const html = sanitizeJobHtml(j.description_html);
      const text = htmlToText(html);
      // Pay: the ATS's structured figure wins (already vetted in the mapper). Greenhouse needs one extra request per job, so it is only made
      // for new or changed jobs, and as a weekly recheck while the run's budget lasts (payPlan). A lookup that fails keeps what is stored.
      let salary: Salary | null = j.salary;
      let payCheckedAt = prev?.pay_checked_at ?? null;
      if (!salary && ats === "greenhouse") {
        const storedPay = hasPay ? { min: prev!.salary_min!, max: prev!.salary_max!, currency: prev!.salary_currency!, period: prev!.salary_period as Salary["period"], basis: (prev!.salary_basis ?? null) as Salary["basis"] } : null;
        if ((plan === "lookup-new" || plan === "lookup-recheck") && payBudget.take(plan)) {
          try {
            salary = await fetchGreenhousePay(c.ats_slug!, j.external_id);
            payCheckedAt = jittered(nowMs);
            if (plan === "lookup-new") pay.new++; else pay.recheck++;
          } catch {
            salary = storedPay; // pay is optional and a failed lookup must not erase a known figure; it stays due
            owed.set(c.id, (owed.get(c.id) ?? 0) + 1);
          }
        } else {
          salary = storedPay;
          if (plan === "stamp-only") { payCheckedAt = jittered(nowMs); pay.stamped++; }
          else if (plan !== "keep") { pay.deferred++; owed.set(c.id, (owed.get(c.id) ?? 0) + 1); }
        }
      }
      // The description may state pay too. If it disagrees with the ATS figure we do not know which is right: show none.
      const textPay = extractSalary(text, loc);
      if (salary && textPay && !samePay(salary, textPay)) {
        stats.payConflicts++;
        salary = null;
      } else {
        salary ??= textPay;
      }

      const workplace = extractWorkplace(j.location, j.workplace_hint, text);
      const key = dedupeKey(c.id, j.title, workplace);
      seenExternal.add(j.external_id);
      rows.set(j.external_id, {
        company_id: c.id,
        source: ats,
        external_id: j.external_id,
        title: j.title.slice(0, 300),
        role_family: cls.family,
        seniority: cls.seniority,
        location: loc,
        countries: parseCountries(loc),
        workplace,
        region: extractRegion(loc, text),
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
        content_hash: h,
        pay_checked_at: payCheckedAt,
      });
    }

    const list = [...rows.values()];
    stats.seen += list.length + stampIds.length;
    stats.new += list.filter((r) => !existing.has(r.external_id)).length;
    if (list.length) {
      const { error } = await supabase.from("jobs").upsert(list, { onConflict: "source,external_id" });
      if (error) {
        errors.push({ company: c.slug, error: `upsert: ${error.message}` });
        fail(`upsert: ${error.message}`);
        return; // do not close anything if we could not write
      }
    }
    for (let i = 0; i < stampIds.length; i += 200) {
      const { error } = await supabase.from("jobs").update({ last_seen_at: now, last_verified_at: now }).in("id", stampIds.slice(i, i + 200));
      if (error) { errors.push({ company: c.slug, error: `stamp: ${error.message}` }); fail(`stamp: ${error.message}`); return; }
    }
    // Close live jobs that are no longer on a board we fetched successfully.
    const gone = [...existing.values()].filter((r) => r.status === "live" && !seenExternal.has(r.external_id)).map((r) => r.id);
    if (gone.length) {
      const { error } = await supabase.from("jobs").update({ status: "closed", closed_at: now }).in("id", gone);
      if (error) errors.push({ company: c.slug, error: `close: ${error.message}` });
      else stats.closed += gone.length;
    }
    nextState.push({ company_id: c.id, content_hash: owed.has(c.id) ? null : hash, listing_count: raw.length, kept_count: seenExternal.size, rejected_title: rejTitle, rejected_url: rejUrl, last_checked_at: now, last_changed_at: now, last_ok_at: now, consecutive_failures: 0, last_error: null, last_duration_ms: Date.now() - started });
    console.log(`  ${c.slug.padEnd(18)} ${ats.padEnd(10)} listings ${String(raw.length).padStart(3)}  kept ${String(seenExternal.size).padStart(3)}  (rewrote ${list.length}, stamped ${stampIds.length})`);
  }

  await mapPool(companies, POOL_SIZE, processCompany);
  const boardsSeconds = (Date.now() - t0) / 1000;
  console.log(`\nBoards: ${boards.changed} processed, ${boards.unchanged} unchanged, ${boards.failed} failed. Jobs: ${boards.jobsProcessed} processed, ${boards.jobsSkipped} unchanged. Pay lookups: ${pay.new} new/changed + ${pay.recheck} rechecks (${pay.deferred} deferred to a later run, ${pay.stamped} figures already stored). ${boardsSeconds.toFixed(1)} s`);

  // Remember what we saw: hashes (only for boards written successfully) and health (every board).
  if (nextState.length) {
    // One batch must give every row the same columns: PostgREST fills a column a row leaves out with NULL, which breaks NOT NULL columns and wipes
    // values. So each partial row (a failed fetch, an unchanged board) is merged onto what we knew, or onto zeros for a board seen the first time.
    const zero = { listing_count: 0, kept_count: 0, rejected_title: 0, rejected_url: 0, consecutive_failures: 0 };
    const merged = nextState.map((n) => ({ ...zero, ...prevState.get(n.company_id), ...n }));
    const { error } = await supabase.from("board_state").upsert(merged, { onConflict: "company_id" });
    if (error) console.warn("WARN: board_state upsert failed:", error.message);
  }

  // Near-duplicate cards (migration 0021): decided here by the same TypeScript as always, stored in jobs.card_key so the SQL feed can group on it.
  // NULL means "its own dedupe_key". Runs over every live job, so it also backfills the first time after the migration.
  try {
    const live: { id: string; company_id: string; title: string; location: string | null; posted_at: string | null; first_seen_at: string; dedupe_key: string; card_key: string | null }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("jobs").select("id, company_id, title, location, posted_at, first_seen_at, dedupe_key, card_key").eq("status", "live").order("id").range(from, from + 999);
      if (error) throw new Error(error.message);
      live.push(...(data ?? []).map((r) => ({ ...r, dedupe_key: r.dedupe_key ?? r.id })));
      if (!data || data.length < 1000) break;
    }
    const collapsed = new Map(collapseNearDuplicates(live).map((r) => [r.id, r.dedupe_key]));
    const changes = live.filter((r) => { const want = collapsed.get(r.id) !== r.dedupe_key ? collapsed.get(r.id)! : null; return want !== r.card_key; });
    const byKey = new Map<string | null, string[]>();
    for (const r of changes) { const want = collapsed.get(r.id) !== r.dedupe_key ? collapsed.get(r.id)! : null; (byKey.get(want) ?? byKey.set(want, []).get(want)!).push(r.id); }
    for (const [key, ids] of byKey) for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from("jobs").update({ card_key: key }).in("id", ids.slice(i, i + 200));
      if (error) throw new Error(error.message);
    }
    console.log(`Cards: ${changes.length} job(s) changed card group`);
  } catch (e) {
    errors.push({ company: "-", error: `card_key: ${e instanceof Error ? e.message : "failed"}` });
  }

  // Exchange rates move daily and jobs do not (migration 0022 stores pay_usd), so bring every job's yearly USD pay up to date.
  try {
    const { data, error } = await supabase.rpc("refresh_pay_usd");
    if (error) throw new Error(error.message);
    console.log(`Pay in USD: ${data ?? 0} job(s) updated for today's rates`);
  } catch (e) {
    errors.push({ company: "-", error: `refresh_pay_usd: ${e instanceof Error ? e.message : "failed"}` });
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

  // Logos: fetched from the company's own domain and stored in our public bucket, so visitors never call a third party.
  // Only when missing (or not ours yet) or last checked 7+ days ago; check dates are staggered so they do not all fall due on one day.
  try {
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/logos/`;
    const { data: cos } = await supabase.from("companies").select("id, slug, domain, logo_url, logo_checked_at");
    const nowMs = Date.now();
    let cached = 0, missing = 0, skipped = 0;
    for (const co of cos ?? []) {
      const ours = !!co.logo_url?.startsWith(base);
      if (ours && !logoDue(co, nowMs) && process.env.FORCE_LOGOS !== "1") { skipped++; continue; }
      await sleep(GAP_MS);
      const logo = await fetchLogo(co.domain);
      const checked = { logo_checked_at: jittered(nowMs) };
      if (!logo) { missing++; await supabase.from("companies").update(ours ? checked : { ...checked, logo_url: null }).eq("id", co.id); continue; }
      const path = `${co.slug}.${logo.ext}`;
      const up = await supabase.storage.from("logos").upload(path, logo.bytes, { contentType: logo.mime, upsert: true });
      if (up.error) { missing++; continue; }
      await supabase.from("companies").update({ ...checked, logo_url: `${base}${path}?v=${new Date().toISOString().slice(0, 10)}` }).eq("id", co.id);
      cached++;
    }
    console.log(`Logos: ${cached} refreshed, ${skipped} not due, ${missing} without one (initials are shown)`);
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
