"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { reportJob } from "@/app/jobs/[slug]/actions";
import { FormError } from "@/components/form-error";
import { Field, fieldProps } from "@/components/form-field";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Button } from "@/components/ui/button";

const REASONS: [string, string][] = [
  ["closed", "The job is closed or filled"],
  ["not_gtm", "It is not a GTM role"],
  ["not_devtool", "The company is not a dev-tool company"],
  ["wrong_info", "Something in it is wrong"],
  ["spam", "It looks like spam or a scam"],
];

/** "Report this job": a small form (reason required, note optional) that ends in a thank-you state. */
export function ReportJob({ jobId }: { jobId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(reportJob, {});
  const v = state.fields ?? {};
  const errors = state.errors ?? {};
  const reasonRef = useRef<HTMLFieldSetElement>(null);
  // The reason is a radio group, so focus its fieldset when it is the thing missing.
  useEffect(() => { if (errors.reason) reasonRef.current?.focus(); }, [state.n, errors.reason]);

  if (state.ok) return <p role="status" className="mt-10 rounded-lg border bg-muted/40 p-4 text-sm">{state.message} If the listing is wrong, it comes down.</p>;
  if (!open) {
    return (
      <p className="mt-10 text-sm text-muted-foreground">
        Something wrong with this listing?{" "}
        <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-0">Report this job</button>
      </p>
    );
  }
  return (
    <section aria-labelledby="report-h" className="mt-10 rounded-lg border border-foreground/20 p-5">
      <h2 id="report-h" className="text-base font-semibold">Report this job</h2>
      <form key={state.n ?? 0} action={action} noValidate className="mt-3 space-y-4">
        <input type="hidden" name="job_id" value={jobId} />
        <fieldset ref={reasonRef} tabIndex={-1} className="outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-describedby={errors.reason ? "reason-error" : undefined}>
          <legend className="text-sm font-medium">What is wrong? <span aria-hidden className="text-destructive">*</span></legend>
          <div className="mt-1">
            {REASONS.map(([k, label]) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 py-1 text-sm leading-snug hover:bg-accent md:min-h-9">
                <input type="radio" name="reason" value={k} defaultChecked={v.reason === k} className="size-[18px] accent-brand" />
                {label}
              </label>
            ))}
          </div>
          {errors.reason && <p id="reason-error" className="mt-1 text-sm text-destructive">{errors.reason}</p>}
        </fieldset>
        <Field id="report-note" label="More detail" error={errors.note}>
          <textarea {...fieldProps("note", errors.note)} id="report-note" rows={3} maxLength={500} defaultValue={v.note}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive md:text-sm" />
        </Field>
        <TurnstileWidget resetKey={state.n ?? 0} />
        <FormError error={errors.reason || errors.note ? undefined : state.error} n={state.n} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending} className="h-11 md:h-9">{pending ? "Sending…" : "Send report"}</Button>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-11 md:h-9">Cancel</Button>
        </div>
        <p className="text-xs text-muted-foreground">No account needed. We don&apos;t store who you are.</p>
      </form>
    </section>
  );
}
