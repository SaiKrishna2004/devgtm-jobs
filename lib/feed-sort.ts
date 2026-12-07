import { hasSalary } from "@/lib/format";

export const SORTS = ["newest", "salary", "company"] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_LABELS: Record<Sort, string> = { newest: "Newest", salary: "Highest pay", company: "Company A–Z" };
/** The two choices offered in the sort bar. "company" still parses so old links keep working. */
export const SORT_CHOICES: readonly Sort[] = ["newest", "salary"];

export const POSTED = ["24h", "7d", "30d"] as const;
export type Posted = (typeof POSTED)[number] | "";
export const POSTED_LABELS: Record<string, string> = { "24h": "Last 24 hours", "7d": "Last 7 days", "30d": "Last 30 days" };
const POSTED_MS: Record<string, number> = { "24h": 24 * 3600e3, "7d": 7 * 24 * 3600e3, "30d": 30 * 24 * 3600e3 };

export const parseSort = (v: string): Sort => ((SORTS as readonly string[]).includes(v) ? (v as Sort) : "newest");
export const parsePosted = (v: string): Posted => ((POSTED as readonly string[]).includes(v) ? (v as Posted) : "");

type Dated = { posted_at: string | null; first_seen_at: string };

/** Posted within the window. Uses the ATS publish date and falls back to first_seen_at, like the date shown on cards. */
export function withinPosted(j: Dated, posted: Posted, now: number): boolean {
  if (!posted) return true;
  const t = new Date(j.posted_at ?? j.first_seen_at).getTime();
  return Number.isFinite(t) && now - t <= POSTED_MS[posted];
}

// Rough USD rates, only used to ORDER salaries from different currencies. Never shown to anyone.
const USD_PER: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.65, SGD: 0.74, CHF: 1.12, INR: 0.012, JPY: 0.0067, SEK: 0.095, NOK: 0.093, DKK: 0.145, PLN: 0.25, BRL: 0.18, ILS: 0.27 };
const PER_YEAR: Record<string, number> = { year: 1, month: 12, hour: 2080 };

type Pay = { salary_min: number | null; salary_max: number | null; salary_currency: string | null; salary_period: string | null };

/** Yearly pay in USD (top of the range), or null when the job has no salary. */
export function annualUsd(p: Pay): number | null {
  if (!hasSalary(p)) return null;
  const top = Math.max(p.salary_min ?? 0, p.salary_max ?? 0);
  return top * (PER_YEAR[p.salary_period ?? "year"] ?? 1) * (USD_PER[(p.salary_currency ?? "").toUpperCase()] ?? 1);
}

type Sortable = Dated & Pay & { pay_usd?: number | null; id: string; company: { name: string } };
const newer = (a: Dated, b: Dated) => (b.posted_at ?? b.first_seen_at).localeCompare(a.posted_at ?? a.first_seen_at);

/** Highest salary first; jobs without a salary go last (newest first among them). */
export function sortBySalary<T extends Sortable>(cards: T[]): T[] {
  return [...cards].sort((a, b) => {
    const x = a.pay_usd !== undefined ? a.pay_usd : annualUsd(a);
    const y = b.pay_usd !== undefined ? b.pay_usd : annualUsd(b);
    if (x == null && y == null) return newer(a, b) || a.id.localeCompare(b.id);
    if (x == null) return 1;
    if (y == null) return -1;
    return y - x || newer(a, b) || a.id.localeCompare(b.id);
  });
}

/** Company name A to Z, newest first within a company. */
export function sortByCompany<T extends Sortable>(cards: T[]): T[] {
  return [...cards].sort((a, b) => a.company.name.localeCompare(b.company.name, "en", { sensitivity: "base" }) || newer(a, b) || a.id.localeCompare(b.id));
}
