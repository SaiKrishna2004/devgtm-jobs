"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toaster";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { STAGES, STAGE_LABELS, type Stage } from "@/lib/application-status";
import { deleteSearch, removeTracked, setStage, withdrawApplication, type MeResult } from "../actions";

const small = "inline-flex h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:h-9";

function useRun() {
  const toast = useToast();
  const router = useRouter();
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<MeResult>, done: { title: string; description?: string }) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast({ title: r.limited ? "Too many changes this hour" : "Not done", description: r.limited ? "Please try again later." : r.error ?? "Please try again.", variant: "error" });
      toast(done);
      router.refresh();
    });
  return { run, busy };
}

export function StageSelect({ jobId, title, stage }: { jobId: string; title: string; stage: Stage }) {
  const { run, busy } = useRun();
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Stage</span>
      <select
        value={stage} disabled={busy} aria-label={`Stage for ${title}`}
        onChange={(e) => { const next = e.target.value as Stage; run(() => setStage(jobId, next), { title: `Moved to ${STAGE_LABELS[next]}` }); }}
        className="h-11 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:h-9"
      >
        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
      </select>
    </label>
  );
}

export function RemoveButton({ jobId, title, saved }: { jobId: string; title: string; saved: boolean }) {
  const { run, busy } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={small} disabled={busy} onClick={() => setOpen(true)}>{saved ? "Remove" : "Stop tracking"}</button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>{saved ? "Remove from saved?" : "Stop tracking this job?"}</AlertDialogTitle>
          <AlertDialogDescription>“{title}” leaves your list. This does not touch any application you sent.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction tone="destructive" onClick={() => run(() => removeTracked(jobId), { title: saved ? "Removed from saved" : "Stopped tracking" })}>{saved ? "Remove" : "Stop tracking"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function WithdrawButton({ appId, title, company }: { appId: string; title: string; company: string }) {
  const { run, busy } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={small} disabled={busy} onClick={() => setOpen(true)}>Withdraw</button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>Withdraw this application?</AlertDialogTitle>
          <AlertDialogDescription>{company} will see that you withdrew from “{title}”. The employer keeps what you sent (your details and resume) until it is deleted automatically after 180 days. You can’t undo this; you would need to apply again.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction tone="destructive" onClick={() => run(() => withdrawApplication(appId), { title: "Application withdrawn" })}>Withdraw</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function DeleteSearchButton({ searchId, name }: { searchId: string; name: string }) {
  const { run, busy } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={small} disabled={busy} onClick={() => setOpen(true)}>Delete</button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
          <AlertDialogDescription>The saved search is removed. Roles on the board are not affected.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction tone="destructive" onClick={() => run(() => deleteSearch(searchId), { title: "Search deleted" })}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
