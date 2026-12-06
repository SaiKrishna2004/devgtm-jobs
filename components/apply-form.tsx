"use client";

import { useActionState } from "react";
import { applyToJob } from "@/app/jobs/[slug]/actions";
import { FormError } from "@/components/form-error";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ApplyForm({ jobId, company }: { jobId: string; company: string }) {
  const [state, action, pending] = useActionState(applyToJob, {});
  const v = state.fields ?? {};
  if (state.ok) return <p id="apply" role="status" className="mt-10 rounded-lg border bg-muted/40 p-4 text-sm">{state.message}</p>;
  return (
    <section id="apply" aria-labelledby="apply-h" className="mt-10 scroll-mt-6 rounded-lg border p-5">
      <h2 id="apply-h" className="text-lg font-semibold">Apply to {company}</h2>
      <form key={state.n ?? 0} action={action} noValidate className="mt-4 space-y-4">
        <input type="hidden" name="job_id" value={jobId} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="a-name">Name</Label><Input id="a-name" name="name" required maxLength={120} autoComplete="name" defaultValue={v.name} /></div>
          <div className="space-y-1.5"><Label htmlFor="a-email">Email</Label><Input id="a-email" name="email" type="email" required maxLength={254} autoComplete="email" defaultValue={v.email} /></div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="a-li">LinkedIn (optional)</Label><Input id="a-li" name="linkedin_url" type="url" maxLength={300} placeholder="https://linkedin.com/in/you" defaultValue={v.linkedin_url} /></div>
        <div className="space-y-1.5">
          <Label htmlFor="a-cv">Resume (PDF, up to 5 MB)</Label>
          <Input id="a-cv" name="resume" type="file" accept="application/pdf,.pdf" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="a-note">Note (optional)</Label>
          <textarea id="a-note" name="note" rows={4} maxLength={2000} defaultValue={v.note}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </div>
        <TurnstileWidget resetKey={state.n ?? 0} />
        <FormError error={state.error} n={state.n} />
        <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send application"}</Button>
        <p className="text-xs text-muted-foreground">Your resume goes only to {company}&apos;s hiring team and is deleted after 180 days.</p>
      </form>
    </section>
  );
}
