/** Pure decisions for the ingest watchdog (app/api/cron/ingest-watchdog). Times in ms. */
export const STALE_HOURS = 14;   // two runs a day, 12 h apart: 14 h without a run means one was missed
export const UNFINISHED_MINUTES = 20;

export type RunRow = { id: number; started_at: string; finished_at: string | null };

/** Runs that started more than 20 min ago and never finished: the job crashed or was cancelled. */
export function unfinishedToFail(runs: RunRow[], now: number): number[] {
  return runs.filter((r) => !r.finished_at && now - Date.parse(r.started_at) > UNFINISHED_MINUTES * 60_000).map((r) => r.id);
}

/**
 * Dispatch the GitHub workflow when the newest run started more than 20 h ago (or there is none).
 * A run that started under 20 min ago and is unfinished is still working: do nothing.
 */
export function shouldDispatch(runs: RunRow[], now: number): boolean {
  const newest = [...runs].sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  if (!newest) return true;
  const age = now - Date.parse(newest.started_at);
  if (!newest.finished_at && age <= UNFINISHED_MINUTES * 60_000) return false;
  return age > STALE_HOURS * 3_600_000;
}

/** What the admin table shows for the last column of a run. */
export function runState(r: RunRow, now: number): "finished" | "running" | "failed" {
  if (r.finished_at) return "finished";
  return now - Date.parse(r.started_at) > UNFINISHED_MINUTES * 60_000 ? "failed" : "running";
}
