"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/toaster";
import { EMPLOYER_STATUSES, STATUS_LABELS, type AppStatus, type EmployerStatus } from "@/lib/application-status";
import { setApplicationStatus } from "@/app/dashboard/actions";

/** The employer's status control for one applicant. The candidate sees the change on "My applications". */
export function StatusSelect({ id, name, initial }: { id: string; name: string; initial: AppStatus }) {
  const toast = useToast();
  const [status, setStatus] = useState<AppStatus>(initial);
  const [busy, start] = useTransition();
  if (status === "withdrawn") return <span className="inline-flex min-h-9 items-center rounded bg-muted px-2 text-sm text-muted-foreground">Withdrawn by applicant</span>;
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Status</span>
      <select
        value={status} disabled={busy} aria-label={`Status for ${name}`}
        onChange={(e) => {
          const next = e.target.value as EmployerStatus, prev = status;
          setStatus(next);
          start(async () => {
            const r = await setApplicationStatus(id, next);
            if (!r.ok) {
              setStatus(prev);
              return toast({ title: r.limited ? "Too many changes this hour" : "Couldn't update the status", description: "Please try again.", variant: "error" });
            }
            toast({ title: `${name}: ${STATUS_LABELS[next]}`, description: "The applicant sees this on their page." });
          });
        }}
        className="h-11 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:h-9"
      >
        {EMPLOYER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
      </select>
    </label>
  );
}
