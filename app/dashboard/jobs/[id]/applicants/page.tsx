import type { Metadata } from "next";
import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { QueryError } from "@/components/query-error";
import { StatusSelect } from "./status-select";
import { isAppStatus } from "@/lib/application-status";
import { notFound, redirect } from "next/navigation";
import { UUID_RE } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Applicants", robots: { index: false } };

export default async function Applicants({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) redirect(`/login?next=/dashboard/jobs/${id}/applicants`);
  const { data: job } = await supabase.from("jobs").select("id, title").eq("id", id).eq("posted_by", auth.claims.sub).maybeSingle();
  if (!job) notFound();
  const { data: apps, error: appsErr } = await supabase
    .from("applications")
    .select("id, name, email, linkedin_url, resume_path, note, created_at, status")
    .eq("job_id", id)
    .order("created_at", { ascending: false });

  return (
    <main className="mx-auto max-w-[900px] px-4 py-8 sm:px-6 sm:py-10">
      <Link href="/dashboard" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground">← Your roles</Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Applicants</h1>
      <p className="mt-1 text-muted-foreground">{job.title}</p>
      {appsErr ? (
        <div className="mt-8"><QueryError what="the applicants" /></div>
      ) : !apps?.length ? (
        <div className="mt-8 rounded-lg border border-dashed px-6 py-12 text-center">
          <h2 className="text-base font-medium">No applications yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">New applications appear here with their resume. Resume links work for 10 minutes each time you open them.</p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-border/60 rounded-lg border">
          {apps.map((a) => (
            <li key={a.id} className="px-4 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">{a.name}</p>
                <LocalTime iso={a.created_at} dateOnly className="text-xs text-muted-foreground" />
              </div>
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <a className="inline-flex min-h-9 items-center underline underline-offset-4" href={`mailto:${a.email}`}>{a.email}</a>
                {a.linkedin_url && <a className="inline-flex min-h-9 items-center underline underline-offset-4" href={a.linkedin_url} target="_blank" rel="noopener noreferrer nofollow">LinkedIn</a>}
                {a.resume_path
                  ? <a className="inline-flex min-h-9 items-center font-medium text-brand underline underline-offset-4" href={`/dashboard/resume/${a.id}`}>Download resume (PDF)</a>
                  : <span className="inline-flex min-h-9 items-center text-muted-foreground">No resume</span>}
              </p>
              {a.note && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{a.note}</p>}
              <div className="mt-2"><StatusSelect id={a.id} name={a.name} initial={isAppStatus(a.status) ? a.status : "received"} /></div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
