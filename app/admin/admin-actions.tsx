"use client";

import { createContext, useContext, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toaster";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { REASON_MAX, REJECT_REASONS } from "@/lib/admin-review";
import { approveJob, blockEmail, bulkReview, closeJobAsAdmin, rejectJob, reopenJobAsAdmin, resolveReport, setAdminRole, setCompanyOptOut, suspendUser, unblockEmail, unsuspendUser, type AdminResult } from "./actions";

const small = "inline-flex h-11 items-center justify-center rounded-lg border px-4 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 md:h-9";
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

      <RejectDialog
        open={reject} onOpenChange={setReject} title="Reject this role?"
        description="The poster sees your reason on their dashboard. A rejected role cannot be reopened by them."
        submit={(canned, text) => run(() => rejectJob(id, canned, text), { title: "Role rejected" })}
      />
    </div>
  );
}

/** Canned reasons (one-tap) plus free text, for rejecting one role or many. At least one of the two is needed. */
function RejectDialog({ open, onOpenChange, title, description, confirm = "Reject role", submit }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description: string; confirm?: string;
  submit: (canned: string | null, text: string) => void;
}) {
  const uid = useId();
  const [canned, setCanned] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const reset = () => { setCanned(null); setText(""); setErr(""); };
  const prefix = canned ? canned.length + 2 : 0;
  return (
    <AlertDialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
        <fieldset>
          <legend className="text-sm font-medium">Reason <span className="text-destructive">*</span></legend>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Common reasons">
            {REJECT_REASONS.map((r) => (
              <button
                key={r} type="button" role="radio" aria-checked={canned === r}
                onClick={() => { setCanned(canned === r ? null : r); setErr(""); }}
                className={`inline-flex min-h-11 items-center rounded-full border px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9 ${canned === r ? "border-brand bg-brand-soft font-medium text-foreground" : "hover:bg-accent"}`}
              >{r}</button>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor={`${uid}-t`} className="text-sm font-medium">Add detail <span className="font-normal text-muted-foreground">(optional with a reason above)</span></label>
          <textarea
            id={`${uid}-t`} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} maxLength={REASON_MAX - prefix} rows={3}
            aria-invalid={!!err} aria-describedby={`${uid}-h`}
            className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <p id={`${uid}-h`} className={`mt-1 text-xs ${err ? "text-destructive" : "text-muted-foreground"}`}>{err || `${text.length}/${REASON_MAX - prefix}`}</p>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            tone="destructive"
            onClick={(e) => {
              if (!canned && !text.trim()) { e.preventDefault(); setErr("Pick a reason or write one the poster can act on."); return; }
              submit(canned, text); reset();
            }}
          >{confirm}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A reason in plain text (required), for closing, reopening, suspending and unsuspending. */
function TextReasonDialog({ open, onOpenChange, title, description, confirm, tone = "destructive", submit }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description: string; confirm: string; tone?: "primary" | "destructive";
  submit: (reason: string) => void;
}) {
  const uid = useId();
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  return (
    <AlertDialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setText(""); setErr(""); } }}>
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
        <div>
          <label htmlFor={`${uid}-r`} className="text-sm font-medium">Reason <span className="text-destructive">*</span></label>
          <textarea
            id={`${uid}-r`} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} maxLength={REASON_MAX} rows={3}
            aria-invalid={!!err} aria-describedby={`${uid}-h`}
            className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <p id={`${uid}-h`} className={`mt-1 text-xs ${err ? "text-destructive" : "text-muted-foreground"}`}>{err || `${text.length}/${REASON_MAX} · recorded in the audit log`}</p>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            tone={tone}
            onClick={(e) => {
              if (!text.trim()) { e.preventDefault(); setErr("A reason is required."); return; }
              submit(text); setText("");
            }}
          >{confirm}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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

/* ---------- Review queue: select several, act once ---------- */
type Sel = { selected: Set<string>; toggle: (id: string) => void; all: string[]; setAll: (on: boolean) => void };
const SelCtx = createContext<Sel | null>(null);

export function BulkReview({ ids, children }: { ids: string[]; children: React.ReactNode }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [approve, setApprove] = useState(false);
  const [reject, setReject] = useState(false);
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const chosen = ids.filter((i) => selected.has(i));        // ignore ids that left the queue
  const ctx: Sel = {
    selected, all: ids,
    toggle: (id) => setSelected((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    setAll: (on) => setSelected(on ? new Set(ids) : new Set()),
  };
  const go = (action: "approve" | "reject", canned: string | null, text: string) =>
    start(async () => {
      const r = await bulkReview(chosen, action, canned, text);
      if (!r.ok) return toast({ title: "Not done", description: r.error, variant: "error" });
      toast({ title: action === "approve" ? `${r.done} approved` : `${r.done} rejected`, description: [r.skipped ? `${r.skipped} skipped: someone already handled them.` : "", r.failed ? `${r.failed} could not be done (for example the poster is suspended or blocked).` : ""].filter(Boolean).join(" ") || undefined });
      setSelected(new Set());
      router.refresh();
    });
  return (
    <SelCtx.Provider value={ctx}>
      <div className="sticky top-0 z-10 -mx-1 mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-background/95 px-3 py-2 backdrop-blur" role="toolbar" aria-label="Bulk review">
        <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-9">
          <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={chosen.length === ids.length && ids.length > 0} onChange={(e) => ctx.setAll(e.target.checked)} aria-label="Select all roles in the queue" />
          <span aria-live="polite">{chosen.length ? `${chosen.length} selected` : `Select all (${ids.length})`}</span>
        </label>
        <span className="flex-1" />
        <button type="button" className={primary} disabled={!chosen.length || pending} onClick={() => setApprove(true)}>Approve selected</button>
        <button type="button" className={`${small} text-destructive`} disabled={!chosen.length || pending} onClick={() => setReject(true)}>Reject selected</button>
      </div>
      {children}
      <AlertDialog open={approve} onOpenChange={setApprove}>
        <AlertDialogContent>
          <AlertDialogTitle>Approve {chosen.length} {chosen.length === 1 ? "role" : "roles"}?</AlertDialogTitle>
          <AlertDialogDescription>They go live on the feed right away. Each approval is written to the audit log.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => go("approve", null, "")}>Approve {chosen.length}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <RejectDialog
        open={reject} onOpenChange={setReject} title={`Reject ${chosen.length} ${chosen.length === 1 ? "role" : "roles"}?`}
        description="Every poster sees the same reason on their dashboard."
        confirm={`Reject ${chosen.length}`} submit={(c, t) => go("reject", c, t)}
      />
    </SelCtx.Provider>
  );
}

export function SelectBox({ id, label }: { id: string; label: string }) {
  const ctx = useContext(SelCtx);
  if (!ctx) return null;
  return (
    <label className="flex min-h-11 items-center md:min-h-0">
      <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={ctx.selected.has(id)} onChange={() => ctx.toggle(id)} aria-label={`Select ${label}`} />
    </label>
  );
}

/* ---------- Jobs tab ---------- */
export function JobAdminButtons({ id, title, status }: { id: string; title: string; status: string }) {
  const { run, busy } = useRun();
  const [open, setOpen] = useState(false);
  const closed = status === "closed";
  if (!closed && status !== "live" && status !== "pending") return null;      // rejected roles stay rejected
  return (
    <>
      <button type="button" className={`${small} ${closed ? "" : "text-destructive"}`} disabled={busy} onClick={() => setOpen(true)}>{closed ? "Reopen" : "Close"}<span className="sr-only"> {title}</span></button>
      <TextReasonDialog
        open={open} onOpenChange={setOpen} tone={closed ? "primary" : "destructive"} confirm={closed ? "Reopen role" : "Close role"}
        title={closed ? "Reopen this role?" : "Close this role?"}
        description={closed
          ? `“${title}” goes back on the feed. An ATS role the company no longer lists is closed again by the next ingest.`
          : `“${title}” leaves the feed. If it comes from the company's own job board it stays closed even if the board still lists it.`}
        submit={(reason) => run(() => (closed ? reopenJobAsAdmin(id, reason) : closeJobAsAdmin(id, reason)), { title: closed ? "Role reopened" : "Role closed" })}
      />
    </>
  );
}

/* ---------- Users tab ---------- */
export function UserButtons({ id, email, isAdmin, isSelf, suspended, adminCount }: { id: string; email: string; isAdmin: boolean; isSelf: boolean; suspended: boolean; adminCount: number }) {
  const { run, busy } = useRun();
  const [role, setRole] = useState(false);
  const [sus, setSus] = useState(false);
  if (isSelf) return <span className="text-[13px] text-muted-foreground">You</span>;
  const lastAdmin = isAdmin && adminCount <= 1;
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={small} disabled={busy || lastAdmin || (!isAdmin && suspended)} onClick={() => setRole(true)} title={lastAdmin ? "There must always be one admin" : undefined}>
        {isAdmin ? "Remove admin" : "Make admin"}<span className="sr-only"> {email}</span>
      </button>
      {!isAdmin && (
        <button type="button" className={`${small} ${suspended ? "" : "text-destructive"}`} disabled={busy} onClick={() => setSus(true)}>
          {suspended ? "Unsuspend" : "Suspend"}<span className="sr-only"> {email}</span>
        </button>
      )}
      <AlertDialog open={role} onOpenChange={setRole}>
        <AlertDialogContent>
          <AlertDialogTitle>{isAdmin ? `Remove admin from ${email}?` : `Make ${email} an admin?`}</AlertDialogTitle>
          <AlertDialogDescription>{isAdmin ? "They lose the admin console immediately." : "They can approve and reject roles, close jobs, suspend users and manage the blocklist."}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction tone={isAdmin ? "destructive" : "primary"} onClick={() => run(() => setAdminRole(id, !isAdmin), { title: isAdmin ? "Admin removed" : "Admin added" })}>{isAdmin ? "Remove admin" : "Make admin"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <TextReasonDialog
        open={sus} onOpenChange={setSus} tone={suspended ? "primary" : "destructive"} confirm={suspended ? "Unsuspend" : "Suspend"}
        title={suspended ? `Unsuspend ${email}?` : `Suspend ${email}?`}
        description={suspended ? "They can post, apply and save again." : "They can still browse, but can't post, edit, apply or save. They see your reason on every page."}
        submit={(reason) => run(() => (suspended ? unsuspendUser(id, reason) : suspendUser(id, reason)), { title: suspended ? "User unsuspended" : "User suspended" })}
      />
    </div>
  );
}

/* ---------- Blocklist ---------- */
export function BlockForm() {
  const { run, busy } = useRun();
  const uid = useId();
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  return (
    <form
      className="mb-5 grid gap-3 rounded-lg border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim().length < 3) { setErr("Enter an email address or a domain."); return; }
        setErr("");
        run(() => blockEmail(value, note), { title: "Added to the blocklist" }, () => { setValue(""); setNote(""); });
      }}
    >
      <div>
        <label htmlFor={`${uid}-v`} className="text-sm font-medium">Email or domain <span className="text-destructive">*</span></label>
        <input id={`${uid}-v`} value={value} onChange={(e) => { setValue(e.target.value); setErr(""); }} maxLength={200} placeholder="name@example.com or example.com" autoComplete="off"
          aria-invalid={!!err} aria-describedby={`${uid}-e`}
          className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9" />
        <p id={`${uid}-e`} className={`mt-1 min-h-4 text-xs ${err ? "text-destructive" : "text-muted-foreground"}`}>{err}</p>
      </div>
      <div>
        <label htmlFor={`${uid}-n`} className="text-sm font-medium">Note <span className="font-normal text-muted-foreground">(optional)</span></label>
        <input id={`${uid}-n`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Why, for the audit log"
          className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9" />
        <p className="mt-1 min-h-4 text-xs">&nbsp;</p>
      </div>
      <button type="submit" className={`${primary} sm:mb-5`} disabled={busy}>Block</button>
    </form>
  );
}

export function UnblockButton({ value }: { value: string }) {
  const { run, busy } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={small} disabled={busy} onClick={() => setOpen(true)}>Remove<span className="sr-only"> {value} from the blocklist</span></button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>Remove {value} from the blocklist?</AlertDialogTitle>
          <AlertDialogDescription>It can sign up and post again.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction tone="primary" onClick={() => run(() => unblockEmail(value), { title: "Removed from the blocklist" })}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
