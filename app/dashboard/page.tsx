import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { jobPath } from "@/components/job-row";
import { Button } from "@/components/ui/button";
import { FAMILY_LABELS, ago } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { closeJob } from "./actions";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

const STATUS: Record<string, string> = { live: "Live", pending: "In review", closed: "Closed", rejected: "Rejected" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ posted?: string }> }) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) redirect("/login?next=/dashboard");
  const { posted } = await searchParams;

  const { data: jobs } = await supabase
    .from("jobs")
    .select("id, title, role_family, status, created_at, company:companies!inner(name, slug)")
    .eq("posted_by", auth.claims.sub)
    .eq("source", "direct")
    .order("created_at", { ascending: false })
    .limit(100);
  const ids = (jobs ?? []).map((j) => j.id);
  const counts = new Map<string, number>();
  if (ids.length) {
    const { data: apps } = await supabase.from("applications").select("job_id").in("job_id", ids);
    for (const a of apps ?? []) counts.set(a.job_id, (counts.get(a.job_id) ?? 0) + 1);
  }

  return (
    <main className="mx-auto max-w-[900px] px-4 py-10 sm:px-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Your roles</h1>
        <Button asChild><Link href="/post">Post a role</Link></Button>
      </div>
      {posted && (
        <p role="status" className="mt-4 rounded-lg border bg-muted/40 p-3 text-sm">
          {posted === "live" ? "Your role is live." : "Thanks. Your role is in review and goes live once we've checked it."}
        </p>
      )}
      {!jobs?.length ? (
        <p className="mt-10 text-muted-foreground">You haven&apos;t posted anything yet.</p>
      ) : (
        <ul className="mt-6 divide-y divide-border/60">
          {jobs.map((j) => {
            const co = j.company as unknown as { name: string };
            const open = j.status === "live" || j.status === "pending";
            return (
              <li key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {j.status === "live" ? <Link href={jobPath({ id: j.id, title: j.title })} className="hover:underline">{j.title}</Link> : j.title}
                  </p>
                  <p className="text-sm text-muted-foreground">{co.name} · {FAMILY_LABELS[j.role_family]} · posted {ago(j.created_at)}</p>
                </div>
                <span className="rounded bg-muted px-2 py-0.5 text-xs">{STATUS[j.status] ?? j.status}</span>
                <Link href={`/dashboard/jobs/${j.id}/applicants`} className="text-sm underline underline-offset-4">
                  {counts.get(j.id) ?? 0} applicant{(counts.get(j.id) ?? 0) === 1 ? "" : "s"}
                </Link>
                {open && (
                  <>
                    <Link href={`/dashboard/jobs/${j.id}/edit`} className="text-sm underline underline-offset-4">Edit</Link>
                    <form action={closeJob}><input type="hidden" name="id" value={j.id} /><button className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">Close</button></form>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
