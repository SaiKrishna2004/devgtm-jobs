import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { UUID_RE, ago } from "@/lib/format";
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
  const { data: apps } = await supabase
    .from("applications")
    .select("id, name, email, linkedin_url, resume_path, note, created_at")
    .eq("job_id", id)
    .order("created_at", { ascending: false });

  return (
    <main className="mx-auto max-w-[900px] px-4 py-10 sm:px-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">← Your roles</Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Applicants</h1>
      <p className="mt-1 text-muted-foreground">{job.title}</p>
      {!apps?.length ? (
        <p className="mt-10 text-muted-foreground">No applications yet.</p>
      ) : (
        <ul className="mt-6 divide-y divide-border/60">
          {apps.map((a) => (
            <li key={a.id} className="py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">{a.name}</p>
                <p className="text-xs text-muted-foreground">{ago(a.created_at)}</p>
              </div>
              <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
                <a className="underline underline-offset-4" href={`mailto:${a.email}`}>{a.email}</a>
                {a.linkedin_url && <a className="underline underline-offset-4" href={a.linkedin_url} target="_blank" rel="noopener noreferrer nofollow">LinkedIn</a>}
                {a.resume_path && <a className="underline underline-offset-4" href={`/dashboard/resume/${a.id}`}>Resume (PDF)</a>}
              </p>
              {a.note && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{a.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
