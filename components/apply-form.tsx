"use client";

import { possessive } from "@/lib/format";
import { useActionState, useState } from "react";
import { applyToJob } from "@/app/jobs/[slug]/actions";
import { FormError } from "@/components/form-error";
import { useMyProfile } from "@/components/use-my-profile";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ApplyForm({ jobId, company }: { jobId: string; company: string }) {
  const [state, action, pending] = useActionState(applyToJob, {});
  const v = state.fields ?? {};
  const me = useMyProfile();
  const [useSaved, setUseSaved] = useState(true);
  const saved = me.hasResume && useSaved;
  if (state.ok) return <p id="apply" role="status" className="mt-10 rounded-lg border bg-muted/40 p-4 text-sm">{state.message}</p>;
  return (
    <section id="apply" aria-labelledby="apply-h" className="mt-10 scroll-mt-6 rounded-lg border p-5">
      <h2 id="apply-h" className="text-lg font-semibold">Apply to {company}</h2>
      <form key={`${state.n ?? 0}-${me.ready}`} action={action} noValidate className="mt-4 space-y-4">
        <input type="hidden" name="job_id" value={jobId} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="a-name">Name</Label><Input id="a-name" name="name" required maxLength={120} autoComplete="name" defaultValue={v.name ?? me.name} /></div>
          <div className="space-y-1.5"><Label htmlFor="a-email">Email</Label><Input id="a-email" name="email" type="email" required maxLength={254} autoComplete="email" defaultValue={v.email ?? me.email} /></div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="a-li">LinkedIn (optional)</Label><Input id="a-li" name="linkedin_url" type="url" maxLength={300} placeholder="https://linkedin.com/in/you" defaultValue={v.linkedin_url ?? me.linkedin} /></div>
        {me.hasResume && (
          <div className="space-y-2">
            <input type="hidden" name="use_default_resume" value={saved ? "1" : "0"} />
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
              <input type="checkbox" checked={useSaved} onChange={(e) => setUseSaved(e.target.checked)} className="size-4 accent-[hsl(var(--brand))]" />
              Use my saved resume (resume.pdf)
            </label>
          </div>
        )}
        {!saved && (
          <div className="space-y-1.5">
            <Label htmlFor="a-cv">Resume (PDF, up to 5 MB)</Label>
            <Input id="a-cv" name="resume" type="file" accept="application/pdf,.pdf" required />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="a-note">Note (optional)</Label>
          <textarea id="a-note" name="note" rows={4} maxLength={2000} defaultValue={v.note}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </div>
        <TurnstileWidget resetKey={state.n ?? 0} />
        <FormError error={state.error} n={state.n} />
        <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send application"}</Button>
        <p className="text-xs text-muted-foreground">Your resume goes only to {possessive(company)} hiring team and is deleted after 180 days.</p>
      </form>
    </section>
  );
}
