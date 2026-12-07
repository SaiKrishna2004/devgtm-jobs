/** Feed filters added in item 28: country, pay, level, experience. All matching is in memory over the cached job list, never SQL. */
export const LEVELS = ["entry", "mid", "senior", "leadership"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABELS: Record<Level, string> = { entry: "Entry", mid: "Mid", senior: "Senior", leadership: "Leadership" };
export const LEVEL_HINTS: Record<Level, string> = {
  entry: "SDR, BDR, Associate, Junior, Intern",
  mid: "Account Executive, Solutions Engineer, CSM, Manager",
  senior: "Senior, Staff, Principal, Lead",
  leadership: "Director, Head of, VP, Chief",
};
/** Stored jobs.seniority (entry/mid/senior/lead/exec, from lib/classify.ts) -> the four filter levels. */
export function levelOf(seniority: string | null | undefined): Level | null {
  switch (seniority) {
    case "entry": return "entry";
    case "mid": return "mid";
    case "senior": case "lead": return "senior";
    case "exec": return "leadership";
    default: return null;
  }
}

export const YEARS = ["0-2", "3-5", "6plus"] as const;
export type YearsBucket = (typeof YEARS)[number];
export const YEARS_LABELS: Record<YearsBucket, string> = { "0-2": "0–2 years", "3-5": "3–5 years", "6plus": "6+ years" };
export function yearsBucket(yearsMin: number | null | undefined): YearsBucket | null {
  if (yearsMin == null || !Number.isFinite(yearsMin) || yearsMin < 0) return null;
  return yearsMin <= 2 ? "0-2" : yearsMin <= 5 ? "3-5" : "6plus";
}

export const PAY_PRESETS = [50, 100, 150, 200, 250] as const; // thousands of USD a year
export const parseMinPay = (v: string): number => { const n = parseInt(v, 10); return (PAY_PRESETS as readonly number[]).includes(n) ? n : 0; };
export type Basis = "" | "base" | "ote";
export const parseBasis = (v: string): Basis => (v === "base" || v === "ote" ? v : "");
export const BASIS_LABELS: Record<Basis, string> = { "": "Either", base: "Base", ote: "OTE" };

export type PayFilter = { minpay: number; basis: Basis; nopay: boolean };
export const payFilterOn = (f: Pick<PayFilter, "minpay" | "basis">) => f.minpay > 0 || f.basis !== "";

/**
 * A job passes the pay filter when its yearly USD figure (top of the range) reaches the minimum and its basis matches.
 * "Base" keeps only figures the posting calls base, "OTE" only OTE; unlabelled figures show under Either.
 * Jobs with no pay are hidden while the filter is on, unless `nopay` (the "show them" link) is set.
 */
export function passesPay(job: { pay_usd: number | null; salary_basis: string | null }, f: PayFilter): boolean {
  if (!payFilterOn(f)) return true;
  if (job.pay_usd == null) return f.nopay;
  if (f.basis && job.salary_basis !== f.basis) return false;
  return job.pay_usd >= f.minpay * 1000;
}

/** The "approx." note for a converted figure: "≈ $95k/yr in USD at 7 Dec's rate". */
export function approxNote(usdPerYear: number): string {
  return `≈ $${Math.round(usdPerYear / 1000)}k a year in USD at the latest daily rate (approx.)`;
}
