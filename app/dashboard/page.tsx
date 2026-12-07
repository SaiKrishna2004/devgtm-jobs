import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { jobPath } from "@/components/job-row";
import { FlashToast } from "@/components/flash-toast";
import { Button } from "@/components/ui/button";
import { QueryError } from "@/components/query-error";
import { queryState } from "@/lib/query-state";
import { FAMILY_LABELS, ago } from "@/lib/format";

const posted = (iso: string) => (Date.now() - new Date(iso).getTime() < 60_000 ? "Posted just now" : `Posted ${ago(iso)}`);
import { createClient } from "@/lib/supabase/server";
import { RoleActions, type RoleStatus } from "./role-actions";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

const BADGE: Record<RoleStatus, { label: string; cls: string }> = {
  live: { label: "Live", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  pending: { label: "In review", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  closed: { label: "Closed", cls: "bg-muted text-muted-foreground" },
  rejected: { label: "Rejected", cls: "bg-destructive/15 text-destructive" },
};

type Row = { id: string; title: string; role_family: string; status: RoleStatus; rejection_reason: string | null; created_at: string; company: { name: string } };

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) redirect("/login?next=/dashboard");

  const res = await supabase
    .from("jobs")
    .select("id, title, role_family, status, rejection_reason, created_at, company:companies!inner(name)")
    .eq("posted_by", auth.claims.sub)
    .eq("source", "direct")
    .order("created_at", { ascending: false })
    .limit(100);
  // A failed query must never look like "no roles yet" (it did once: the deploy ran before migration 0009).
  const state = queryState(res as unknown as { data: Row[] | null; error: unknown });
  const jobs = state.kind === "rows" ? state.rows : [];
  const ids = jobs.map((j) => j.id);
  const counts = new Map<string, number>();
  let failed = state.kind === "error";
  if (ids.length) {
    const { data: apps, error: appsErr } = await supabase.from("applications").select("job_id").in("job_id", ids);
    if (appsErr) failed = true;
    for (const a of apps ?? []) counts.set(a.job_id, (counts.get(a.job_id) ?? 0) + 1);
  }
  const active = jobs.filter((j) => j.status === "live" || j.status === "pending");
  const closed = jobs.filter((j) => j.status === "closed" || j.status === "rejected");

  const list = (rows: Row[]) => (
    <ul className="divide-y divide-border/60 rounded-lg border">
      {rows.map((j) => {
        const n = counts.get(j.id) ?? 0;
        const b = BADGE[j.status];
        return (
          <li key={j.id} className="flex items-center gap-3 px-3 py-3 sm:px-4">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 font-medium">{j.title}</p>
              <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{j.company.name} · {FAMILY_LABELS[j.role_family]}</p>
              {/* One row on a phone: status, posted, applicants. The long company line above truncates instead of wrapping. */}
              <p className="mt-1.5 flex items-center gap-x-2 whitespace-nowrap text-[13px] text-muted-foreground">
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${b.cls}`}>{b.label}</span>
                <span>{posted(j.created_at)}</span>
                <span aria-hidden>·</span>
                <Link href={`/dashboard/jobs/${j.id}/applicants`} className="inline-flex min-h-9 items-center underline underline-offset-4 hover:text-foreground">
                  {n} applicant{n === 1 ? "" : "s"}
                </Link>
              </p>
              {j.status === "rejected" && j.rejection_reason && (
                <p className="mt-2 rounded-md bg-destructive/10 px-2.5 py-1.5 text-[13px] text-destructive"><span className="font-medium">Why it was rejected:</span> {j.rejection_reason}</p>
              )}
            </div>
            <RoleActions id={j.id} title={j.title} status={j.status} href={jobPath({ id: j.id, title: j.title })} />
          </li>
        );
      })}
    </ul>
  );

  return (
    <main className="mx-auto max-w-[900px] px-4 py-8 sm:px-6 sm:py-10">
      <Suspense><FlashToast /></Suspense>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Your roles</h1>
        <Button asChild className="h-11 md:h-9"><Link href="/post">Post a role</Link></Button>
      </div>

      {failed ? (
        <div className="mt-8"><QueryError what="your roles" /></div>
      ) : jobs.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed px-6 py-12 text-center">
          <h2 className="text-base font-medium">No roles yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">Post a GTM role and it shows up here with its applicants.</p>
          <Button asChild className="mt-5 h-11 md:h-9"><Link href="/post">Post your first role</Link></Button>
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {active.length > 0 && <section aria-labelledby="open-h"><h2 id="open-h" className="mb-2 text-sm font-medium">Open <span className="font-mono text-muted-foreground">{active.length}</span></h2>{list(active)}</section>}
          {closed.length > 0 && <section aria-labelledby="closed-h"><h2 id="closed-h" className="mb-2 text-sm font-medium">Closed <span className="font-mono text-muted-foreground">{closed.length}</span></h2>{list(closed)}</section>}
        </div>
      )}
    </main>
  );
}
