"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toaster";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { approveJob, rejectJob, resolveReport, setCompanyOptOut, type AdminResult } from "./actions";

const small = "inline-flex h-11 items-center justify-center rounded-lg border px-4 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:h-9";
const primary = "inline-flex h-11 items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 md:h-9";

/** Runs an admin action, toasts the outcome and refreshes the page data. */
function useRun() {
  const toast = useToast();
  const router = useRouter();
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<AdminResult>, done: { title: string; description?: string }, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast({ title: "Not done", description: r.error, variant: "error" });
      toast(done);
      after?.();
      router.refresh();
    });
  return { run, busy };
}

export function ReviewButtons({ id, title, company }: { id: string; title: string; company: string }) {
  const { run, busy } = useRun();
  const [approve, setApprove] = useState(false);
  const [reject, setReject] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={primary} onClick={() => setApprove(true)} disabled={busy}>Approve</button>
      <button type="button" className={`${small} text-destructive`} onClick={() => setReject(true)} disabled={busy}>Reject</button>

      <AlertDialog open={approve} onOpenChange={setApprove}>
        <AlertDialogContent>
          <AlertDialogTitle>Approve this role?</AlertDialogTitle>
          <AlertDialogDescription>“{title}” at {company} goes live on the feed right away.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => run(() => approveJob(id), { title: "Role approved", description: "It is live." })}>Approve</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={reject} onOpenChange={(o) => { setReject(o); if (!o) setErr(""); }}>
        <AlertDialogContent>
          <AlertDialogTitle>Reject this role?</AlertDialogTitle>
          <AlertDialogDescription>The poster sees your reason on their dashboard. A rejected role cannot be reopened by them.</AlertDialogDescription>
          <div>
            <label htmlFor={`reason-${id}`} className="text-sm font-medium">Reason <span className="text-destructive">*</span></label>
            <textarea
              id={`reason-${id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={3}
              aria-invalid={!!err} aria-describedby={`reason-help-${id}`}
              className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p id={`reason-help-${id}`} className={`mt-1 text-xs ${err ? "text-destructive" : "text-muted-foreground"}`}>{err || `${reason.length}/300`}</p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              tone="destructive"
              onClick={(e) => {
                if (!reason.trim()) { e.preventDefault(); setErr("Add a reason the poster can act on."); return; }
                run(() => rejectJob(id, reason), { title: "Role rejected" }, () => setReason(""));
              }}
            >Reject role</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function ReportButtons({ id, title }: { id: number; title: string }) {
  const { run, busy } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={small} disabled={busy} onClick={() => run(() => resolveReport(id, false), { title: "Report dismissed" })}>Dismiss</button>
      <button type="button" className={`${small} text-destructive`} disabled={busy} onClick={() => setOpen(true)}>Close job</button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>Close this job?</AlertDialogTitle>
          <AlertDialogDescription>“{title}” leaves the feed and every open report on it is resolved.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction tone="destructive" onClick={() => run(() => resolveReport(id, true), { title: "Job closed" })}>Close job</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function OptOutButton({ id, name, optedOut }: { id: string; name: string; optedOut: boolean }) {
  const { run, busy } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={small} disabled={busy} onClick={() => setOpen(true)}>{optedOut ? "Opt back in" : "Opt out"}</button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>{optedOut ? `Opt ${name} back in?` : `Opt ${name} out?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {optedOut ? "Its roles can appear on the feed again after the next ingest." : "Its roles disappear from the feed and the company is skipped by ingest."}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction tone={optedOut ? "primary" : "destructive"} onClick={() => run(() => setCompanyOptOut(id, !optedOut), { title: optedOut ? "Company opted back in" : "Company opted out" })}>
              {optedOut ? "Opt back in" : "Opt out"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
