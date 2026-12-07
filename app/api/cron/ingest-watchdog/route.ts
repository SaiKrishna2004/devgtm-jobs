import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { allow } from "@/lib/rate-limit";
import { shouldDispatch, unfinishedToFail, type RunRow } from "@/lib/ingest-watchdog";
import { createAdminClient } from "@/lib/supabase/admin";

// Backup for the GitHub schedule (GitHub can skip scheduled runs). Vercel Cron calls this once a day with
// `Authorization: Bearer $CRON_SECRET`. If the newest ingest run is older than 20 h it asks GitHub to run the workflow.
// Ingest is idempotent, so a double run is harmless. Same pattern as /api/revalidate: rate limit first, constant-time secret check,
// no details in any response.
const WORKFLOW_URL = "https://api.github.com/repos/SaiKrishna2004/devgtm-jobs/actions/workflows/daily-ingest.yml/dispatches";
const reply = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

function sameSecret(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!(await allow("ingest-watchdog", 30))) return reply(429, { ok: false });
  const bearer = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? null;
  if (!sameSecret(bearer, process.env.CRON_SECRET)) return reply(401, { ok: false });

  try {
    const db = createAdminClient();
    const { data, error } = await db.from("ingest_runs").select("id, started_at, finished_at").order("started_at", { ascending: false }).limit(20);
    if (error) return reply(500, { ok: false });
    const runs = (data ?? []) as RunRow[];
    const now = Date.now();

    // A run that never finished (crashed, cancelled, timed out) is recorded as failed so the admin table is honest.
    const failed = unfinishedToFail(runs, now);
    if (failed.length) {
      await db.from("ingest_runs").update({ finished_at: new Date().toISOString(), errors: [{ company: "-", error: "run did not finish within 20 minutes" }] }).in("id", failed);
      for (const r of runs) if (failed.includes(r.id)) r.finished_at = new Date().toISOString();
    }

    if (!shouldDispatch(runs, now)) return reply(200, { ok: true, dispatched: false, failed: failed.length });
    const token = process.env.GITHUB_DISPATCH_TOKEN;
    if (!token) return reply(500, { ok: false });
    const res = await fetch(WORKFLOW_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "devgtm-jobs-watchdog" },
      body: JSON.stringify({ ref: "main" }),
      cache: "no-store",
    });
    return reply(res.status === 204 ? 200 : 502, { ok: res.status === 204, dispatched: res.status === 204, failed: failed.length });
  } catch {
    return reply(500, { ok: false });
  }
}
