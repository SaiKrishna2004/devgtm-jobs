"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { deleteAccount, exportMyData, removeDefaultResume, saveProfile, signOutEverywhere, signOutHere, uploadDefaultResume } from "@/app/account/actions";
import { FormError } from "@/components/form-error";
import { Field, fieldProps, useFocusFirstError } from "@/components/form-field";
import { ProfileFields } from "@/components/profile-fields";
import { useToast } from "@/components/toaster";
import { notifyProfileChanged } from "@/components/use-my-profile";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DELETE_PHRASE, type Intent } from "@/lib/profile";

const card = "mt-8 border-t pt-6";
const h2 = "text-lg font-semibold tracking-tight";

export function AccountSections({ email, isAdmin, hasResume, defaults, countries }: {
  email: string; isAdmin: boolean; hasResume: boolean; defaults: Record<string, string>; countries: string[];
}) {
  return (
    <div>
      <ProfileSection defaults={defaults} countries={countries} email={email} />
      <ResumeSection hasResume={hasResume} />
      <SessionSection />
      <DataSection />
      <DeleteSection isAdmin={isAdmin} />
    </div>
  );
}

function ProfileSection({ defaults, countries, email }: { defaults: Record<string, string>; countries: string[]; email: string }) {
  const [state, action, pending] = useActionState(saveProfile, {});
  const toast = useToast();
  const v = { ...defaults, ...(state.fields ?? {}) };
  const errors = state.errors ?? {};
  const [intent, setIntent] = useState<Intent | "">((defaults.intent as Intent) || "");
  useFocusFirstError(state.n, Object.keys(errors).length > 0);
  useEffect(() => { if (state.ok) { toast({ title: "Profile saved" }); notifyProfileChanged(); } }, [state.ok, state.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section aria-labelledby="profile-h" className="mt-8">
      <h2 id="profile-h" className={h2}>Profile</h2>
      <form key={state.n ?? 0} action={action} noValidate className="mt-4 space-y-5" data-testid="profile-form">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" value={email} readOnly className="h-11 bg-muted/40 md:h-9" aria-describedby="email-hint" />
          <p id="email-hint" className="text-xs text-muted-foreground">You sign in with this address. It can&apos;t be changed here.</p>
        </div>
        <ProfileFields v={v} errors={errors} countries={countries} intent={intent} onIntent={setIntent} />
        <FormError error={state.error} n={state.n} focus={!state.errors || Object.keys(state.errors).length === 0} />
        <Button type="submit" disabled={pending} className="h-11 md:h-9">{pending ? "Saving…" : "Save profile"}</Button>
      </form>
    </section>
  );
}

function ResumeSection({ hasResume }: { hasResume: boolean }) {
  const [state, action, pending] = useActionState(uploadDefaultResume, {});
  const [have, setHave] = useState(hasResume);
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  useEffect(() => { if (state.ok) { setHave(true); toast({ title: "Resume saved" }); } }, [state.ok, state.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section aria-labelledby="resume-h" className={card}>
      <h2 id="resume-h" className={h2}>Default resume</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A PDF up to 5 MB, kept private and used only to prefill the apply form on roles posted directly here. {have ? "A resume is saved." : "None saved yet."}
      </p>
      <form key={state.n ?? 0} action={action} className="mt-4 space-y-3" data-testid="resume-form">
        <Field id="resume" label={have ? "Replace resume (PDF)" : "Resume (PDF)"} required={false}>
          <Input id="resume" name="resume" type="file" accept="application/pdf,.pdf" required className="h-11 py-2 md:h-9 md:py-1" />
        </Field>
        <FormError error={state.error ?? err ?? undefined} n={state.n} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending} className="h-11 md:h-9">{pending ? "Uploading…" : have ? "Replace resume" : "Save resume"}</Button>
          {have && (
            <Button type="button" variant="outline" disabled={busy} className="h-11 md:h-9"
              onClick={() => start(async () => { const r = await removeDefaultResume(); if (r.ok) { setHave(false); setErr(null); toast({ title: "Resume removed" }); } else setErr(r.error ?? "Try again."); })}>
              Remove resume
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}

function SessionSection() {
  return (
    <section aria-labelledby="session-h" className={card}>
      <h2 id="session-h" className={h2}>Sign out</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        <form action={signOutHere}><Button type="submit" variant="outline" className="h-11 md:h-9">Sign out</Button></form>
        <form action={signOutEverywhere}><Button type="submit" variant="ghost" className="h-11 text-muted-foreground md:h-9">Sign out of all devices</Button></form>
      </div>
    </section>
  );
}

function DataSection() {
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  return (
    <section aria-labelledby="data-h" className={card}>
      <h2 id="data-h" className={h2}>Download my data</h2>
      <p className="mt-1 text-sm text-muted-foreground">A JSON file with your profile, the applications you sent here, saved jobs, saved searches and roles you posted. Only your own data.</p>
      <div className="mt-4">
        <Button type="button" variant="outline" disabled={busy} className="h-11 md:h-9" onClick={() => start(async () => {
          setErr(null);
          const r = await exportMyData();
          if (!r.ok) return setErr(r.error);
          const url = URL.createObjectURL(new Blob([r.json], { type: "application/json" }));
          const a = Object.assign(document.createElement("a"), { href: url, download: r.filename });
          document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
          toast({ title: "Download started" });
        })}>{busy ? "Preparing…" : "Download my data"}</Button>
        {err && <p role="alert" className="mt-2 text-sm text-destructive">{err}</p>}
      </div>
    </section>
  );
}

function DeleteSection({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [state, action, pending] = useActionState(deleteAccount, {});
  const ready = typed.trim().toLowerCase() === DELETE_PHRASE;
  return (
    <section aria-labelledby="delete-h" className={`${card} mb-10`}>
      <h2 id="delete-h" className={`${h2} text-destructive`}>Delete account</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Deletes your profile, saved jobs, saved searches and your default resume, and signs you out everywhere. Applications you already sent stay with the employer until they are deleted automatically after 180 days. This can&apos;t be undone.
      </p>
      {isAdmin ? <p className="mt-3 text-sm">Admin accounts can&apos;t be deleted here.</p> : (
        <div className="mt-4">
          <Button type="button" variant="destructive" className="h-11 md:h-9 dark:bg-red-600 dark:text-white dark:hover:bg-red-500" onClick={() => { setTyped(""); setOpen(true); }}>Delete my account…</Button>
        </div>
      )}
      <AlertDialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <AlertDialogContent>
          <AlertDialogTitle>Delete your account?</AlertDialogTitle>
          <AlertDialogDescription>This removes your account and your saved data for good. Type <strong>{DELETE_PHRASE}</strong> to confirm.</AlertDialogDescription>
          <form action={action} className="mt-3 space-y-3" data-testid="delete-form">
            <label htmlFor="confirm" className="sr-only">Type {DELETE_PHRASE} to confirm</label>
            <Input {...fieldProps("confirm", state.errors?.confirm)} name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={DELETE_PHRASE} className="h-11 text-base md:h-9 md:text-sm" />
            <FormError error={state.error} n={state.n} />
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={pending}>Cancel</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={!ready || pending} className="h-11 sm:h-10">{pending ? "Deleting…" : "Delete my account"}</Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
