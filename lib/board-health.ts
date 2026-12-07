/** One board's health, from what the ingest stores in board_state after every run. Pure, so the admin tab and its tests share one rule. */
export type BoardRow = {
  consecutive_failures: number; last_ok_at: string | null; last_checked_at: string | null; last_error: string | null;
  last_duration_ms: number | null; listing_count: number; kept_count: number;
};
export type Health = "failing" | "stale" | "slow" | "empty" | "ok" | "unknown";

export const FAIL_FLAG = 3;                 // consecutive failed runs before a board is flagged
export const STALE_AFTER_MS = 3 * 24 * 3600e3; // no successful fetch for 3 days
export const SLOW_MS = 5_000;                // a single board fetch slower than this

export function boardHealth(r: BoardRow, now = Date.now()): { status: Health; why: string } {
  if (!r.last_checked_at) return { status: "unknown", why: "Not checked yet" };
  if (r.consecutive_failures >= FAIL_FLAG) return { status: "failing", why: `${r.consecutive_failures} failed runs in a row${r.last_error ? `: ${r.last_error}` : ""}` };
  if (!r.last_ok_at || now - new Date(r.last_ok_at).getTime() > STALE_AFTER_MS) return { status: "stale", why: "No successful fetch in 3 days" };
  if (r.listing_count === 0) return { status: "empty", why: "The board loaded but lists no jobs" };
  if (r.last_duration_ms != null && r.last_duration_ms > SLOW_MS) return { status: "slow", why: `Took ${(r.last_duration_ms / 1000).toFixed(1)} s` };
  return { status: "ok", why: r.consecutive_failures > 0 ? `${r.consecutive_failures} failed run, recovered` : "Healthy" };
}

const ORDER: Health[] = ["failing", "stale", "empty", "slow", "unknown", "ok"];
/** Worst first, then by name. */
export function sortByHealth<T extends { name: string; health: { status: Health } }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => ORDER.indexOf(a.health.status) - ORDER.indexOf(b.health.status) || a.name.localeCompare(b.name));
}
