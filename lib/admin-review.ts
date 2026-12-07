/** Pure helpers for the admin review queue and the admin forms. Shared by the server actions and the screens. */

export const REJECT_REASONS = ["Not a GTM role", "Not a dev-tool company", "Duplicate", "Missing info", "Looks fake"] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];
export const REASON_MAX = 300;

/** A canned reason, free text, or both ("Not a GTM role: this is a support position"). null when there is nothing to send. */
export function composeReason(canned: string | null | undefined, text: string | null | undefined): string | null {
  const c = canned && (REJECT_REASONS as readonly string[]).includes(canned) ? canned : null;
  const t = (text ?? "").trim().replace(/\s+/g, " ");
  const out = c && t ? `${c}: ${t}` : c ?? (t || null);
  return out && out.length <= REASON_MAX ? out : null;
}

/** Review SLA: a pending role should be looked at within a day. */
export const SLA_DUE_MS = 12 * 3600_000;
export const SLA_OVERDUE_MS = 24 * 3600_000;
export type Sla = "ok" | "due" | "overdue";
export function slaState(createdAt: string | null | undefined, now: number): Sla {
  const t = createdAt ? Date.parse(createdAt) : NaN;
  if (!Number.isFinite(t)) return "ok";
  const age = now - t;
  return age > SLA_OVERDUE_MS ? "overdue" : age > SLA_DUE_MS ? "due" : "ok";
}

/** Page offset for the 25-a-page tabs. Anything that is not a positive whole number is page 1. */
export const PAGE_SIZE = 25;
export function pageOf(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
}
