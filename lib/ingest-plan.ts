/**
 * Pure decisions for the ingest run (Batch S step 1), kept out of scripts/ingest.ts so they are unit-tested.
 * Idea: a run does only the work that can have changed. Measured 7 Dec 2026: boards are 31 s of a 250-305 s run; the rest was a pay
 * lookup per Greenhouse job without a stored figure and a logo refresh per company, every run. docs/SCALING.md has the numbers.
 */
import { createHash } from "node:crypto";
import type { RawJob } from "./ats/types";

/** Bump when classification, sanitizing, fact extraction or pay rules change: every board and job is then processed in full once. */
export const PIPELINE_VERSION = 1;

const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

/** Hash of one listing's content. Not posted_at (it does not change what we store but the pay). */
export const jobHash = (j: RawJob): string =>
  sha(JSON.stringify([PIPELINE_VERSION, j.title, j.location, j.workplace_hint, j.description_html, j.apply_url, j.salary]));

/** Hash of a whole board as we parse it, independent of the order the ATS lists jobs in. Includes the company's domain (it decides which apply URLs are allowed). */
export function boardHash(company: { domain: string; ats: string; ats_slug: string }, raw: RawJob[]): string {
  const parts = raw.map((j) => `${j.external_id}:${jobHash(j)}:${j.posted_at ?? ""}`).sort();
  return sha(JSON.stringify([PIPELINE_VERSION, company.domain, company.ats, company.ats_slug, parts]));
}

export const DAY_MS = 24 * 3600e3;
export const PAY_RECHECK_MS = 7 * DAY_MS;
export const LOGO_RECHECK_MS = 7 * DAY_MS;

/** "now" minus 0-3 days, so rechecks that start together do not all fall due on the same day again. */
export const jittered = (now: number, rand: () => number = Math.random): string => new Date(now - Math.floor(rand() * 3 * DAY_MS)).toISOString();

export type PayPlan = "lookup-new" | "lookup-recheck" | "stamp-only" | "keep";

/**
 * What to do about pay for one Greenhouse job (the only ATS that needs an extra request per job).
 *  lookup-new      new job, changed content, or a forced run: always looked up
 *  lookup-recheck  never checked and no stored figure, or last checked 7+ days ago: looked up while the run's budget lasts
 *  stamp-only      has a stored figure from before this was tracked: trust it, just record a (jittered) check date
 *  keep            checked recently: keep what is stored, no request
 */
export function payPlan(a: { isNew: boolean; hashChanged: boolean; hasPay: boolean; payCheckedAt: string | null; now: number; force: boolean }): PayPlan {
  if (a.force || a.isNew || a.hashChanged) return "lookup-new";
  if (!a.payCheckedAt) return a.hasPay ? "stamp-only" : "lookup-recheck";
  return a.now - Date.parse(a.payCheckedAt) >= PAY_RECHECK_MS ? "lookup-recheck" : "keep";
}

/** Caps the lookups in one run, so a backlog drains over a few runs instead of making one run long. Rechecks have a lower cap than new jobs. */
export class PayBudget {
  private used = 0;
  constructor(private readonly recheckCap = 150, private readonly hardCap = 400) {}
  take(plan: "lookup-new" | "lookup-recheck"): boolean {
    const cap = plan === "lookup-new" ? this.hardCap : this.recheckCap;
    if (this.used >= cap) return false;
    this.used++;
    return true;
  }
  get lookups() { return this.used; }
}

/** Logos are refreshed when missing or 7+ days old. */
export const logoDue = (c: { logo_url: string | null; logo_checked_at: string | null }, now: number): boolean =>
  !c.logo_url || !c.logo_checked_at || now - Date.parse(c.logo_checked_at) >= LOGO_RECHECK_MS;

/** Runs `fn` over `items` with at most `limit` in flight, starting them in order. Resolves when all are done; never rejects (fn handles its own errors). */
export async function mapPool<T>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => { for (;;) { const i = next++; if (i >= items.length) return; await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
