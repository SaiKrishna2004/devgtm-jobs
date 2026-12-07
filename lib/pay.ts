import type { Salary } from "./facts";

/**
 * One gate for every pay figure, whatever its source (docs/SOURCING.md). The rule is: if we are not sure, show nothing.
 *  - OTE / total-compensation figures are dropped. The card has no "OTE" label, so showing "£98k-£132k" for an SDR whose
 *    BASE is far lower would mislead (LiveKit SDR London, Dec 2026). They come back when the schema can carry the label.
 *  - A figure beside commission or bonus that does not say "base" is of unknown basis: dropped (LangChain SDR London).
 *  - Impossible-for-the-period amounts are dropped, never "fixed": Ashby shows "$200 - $240" a year for what is plainly
 *    $200k-$240k (OpenRouter, CodeRabbit) but we do not guess the missing "k".
 *  - Ranges wider than 3x are treated as data errors.
 */
export const OTE_RE = /\bOTE\b|on[- ]target|total (?:cash|comp(?:ensation)?)|target (?:cash|total)|incl(?:uding|udes?)? (?:commission|bonus)/i;
const BASE_RE = /\bbase\b/i;

const BOUNDS: Record<Salary["period"], [number, number]> = { year: [15_000, 2_000_000], month: [1_500, 200_000], hour: [8, 1_000] };

export type PayContext = {
  /** Any text the ATS attached to the figure: "OTE $132K – $178K", "Base Salary $85K – $105K", a title/blurb. */
  label?: string | null;
  /** The ATS lists commission or bonus beside the figure. */
  variablePay?: boolean;
};

export type PayVerdict = { pay: Salary | null; why: "ok" | "none" | "ote" | "unknown_basis" | "bad_currency" | "bad_range" | "implausible_amount" | "too_wide" };

/** The decision and the reason for it (the audit counts the reasons). */
export function judgePay(s: Salary | null | undefined, ctx: PayContext = {}): PayVerdict {
  if (!s) return { pay: null, why: "none" };
  const label = ctx.label ?? "";
  if (OTE_RE.test(label)) return { pay: null, why: "ote" };
  if (ctx.variablePay && !BASE_RE.test(label)) return { pay: null, why: "unknown_basis" };
  if (!/^[A-Z]{3}$/.test(s.currency)) return { pay: null, why: "bad_currency" };
  if (!(s.min > 0) || !(s.max >= s.min)) return { pay: null, why: "bad_range" };
  const [lo, hi] = BOUNDS[s.period];
  if (s.min < lo || s.max > hi) return { pay: null, why: "implausible_amount" };
  if (s.max / s.min > 3) return { pay: null, why: "too_wide" };
  return { pay: s, why: "ok" };
}

export const vetPay = (s: Salary | null | undefined, ctx: PayContext = {}): Salary | null => judgePay(s, ctx).pay;

/** Do two figures say the same thing (same currency, both ends within 10%)? Used when the ATS and the description both state pay. */
export function samePay(a: Salary, b: Salary): boolean {
  if (a.currency !== b.currency || a.period !== b.period) return false;
  const close = (x: number, y: number) => Math.abs(x - y) <= 0.1 * Math.max(x, y);
  return close(a.min, b.min) && close(a.max, b.max);
}
