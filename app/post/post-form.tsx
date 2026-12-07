"use client";

import { useActionState, useRef, useState } from "react";
import { FormError } from "@/components/form-error";
import { Field, fieldProps, useFocusFirstError } from "@/components/form-field";
import { JobFields } from "@/components/job-fields";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitJob, type PostState } from "./actions";

export type CompanyChoice = { id: string; name: string; domain: string; verified: boolean };

const sel = "flex h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9 md:text-sm";
const inp = "h-11 text-base aria-[invalid=true]:border-destructive md:h-9 md:text-sm";

function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Details", "Preview", "Publish"];
  return (
    <ol aria-label="Progress" className="flex items-center gap-2 text-sm">
      {steps.map((s, i) => {
        const n = i + 1;
        return (
          <li key={s} aria-current={n === current ? "step" : undefined} className="flex items-center gap-2">
            <span className={`flex size-6 items-center justify-center rounded-full border text-xs ${n <= current ? "border-brand bg-brand text-brand-foreground" : "text-muted-foreground"}`}>{n}</span>
            <span className={n === current ? "font-medium" : "text-muted-foreground"}>{s}</span>
            {n < 3 && <span aria-hidden className="mx-1 h-px w-6 bg-border" />}
          </li>
        );
      })}
    </ol>
  );
}

export function PostForm({ companies, emailDomain, personalEmail }: { companies: CompanyChoice[]; emailDomain: string; personalEmail: boolean }) {
  const [state, action, pending] = useActionState<PostState, FormData>(submitJob, {});
  const v = state.fields ?? {};
  const errors = state.errors ?? {};
  const formRef = useRef<HTMLFormElement>(null);
  const intent = useRef<HTMLInputElement>(null);
  const [companyId, setCompanyId] = useState(companies[0]?.id ?? "");
  const [confirm, setConfirm] = useState<string | null>(null); // the title being confirmed
  useFocusFirstError(state.n, Object.keys(errors).length > 0);

  const chosen = companies.find((c) => c.id === (v.company_id ?? companyId));
  const goesLive = !!chosen?.verified;
  const step: 1 | 2 | 3 = pending && intent.current?.value === "publish" ? 3 : state.preview ? 2 : 1;

  const setIntent = (value: "preview" | "publish") => { if (intent.current) intent.current.value = value; };

  // React 19 resets a form after every action and select defaults do not follow defaultValue, which blanked
  // role_family / workplace after Preview. Remounting on each result restores every field from state.fields.
  return (
    <div className="space-y-6">
      <Steps current={step} />
      {personalEmail && (
        <p role="note" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          You&apos;re signed in with a personal email ({emailDomain}), so your role goes to review before it appears. Sign in with your company email to publish instantly.
        </p>
      )}
      <p className="text-sm text-muted-foreground"><span className="text-destructive">*</span> required</p>

      <form ref={formRef} key={state.n ?? 0} action={action} noValidate className="space-y-5" data-testid="post-form">
        <input ref={intent} type="hidden" name="intent" defaultValue="preview" />

        {companies.length > 0 ? (
          <Field id="company_id" label="Company" required error={errors.company_id}
            hint={goesLive ? `Your email matches ${chosen?.domain}, so this posts straight away.` : "Posts for your company wait in our review queue before going live."}>
            <select {...fieldProps("company_id", errors.company_id)} value={v.company_id ?? companyId} onChange={(e) => setCompanyId(e.target.value)} className={sel}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.domain})</option>)}
            </select>
          </Field>
        ) : (
          <fieldset className="space-y-4 rounded-lg border p-4">
            <legend className="px-1 text-sm font-medium">Your company</legend>
            <p className="text-xs text-muted-foreground">We don&apos;t list a company for you yet. Posts wait in our review queue.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="name" label="Name" required error={errors.name}><Input {...fieldProps("name", errors.name)} className={inp} maxLength={100} defaultValue={v.name} /></Field>
              <Field id="domain" label="Company domain" required error={errors.domain}><Input {...fieldProps("domain", errors.domain)} className={inp} maxLength={100} placeholder="acme.dev" defaultValue={v.domain} /></Field>
            </div>
            <Field id="website" label="Website" error={errors.website}><Input {...fieldProps("website", errors.website)} className={inp} type="url" maxLength={200} placeholder="https://acme.dev" defaultValue={v.website} /></Field>
          </fieldset>
        )}

        <JobFields v={v} errors={errors} />

        {state.preview && (
          <section aria-labelledby="pv" className="rounded-lg border p-4">
            <h2 id="pv" className="text-sm font-medium">Preview</h2>
            <p className="mt-1 text-lg font-semibold">{v.title}</p>
            <div className="job-desc mt-3 max-w-[68ch] text-[15px] leading-7" dangerouslySetInnerHTML={{ __html: state.preview }} />
            <div className="mt-4 space-y-3 border-t pt-4"><TurnstileWidget resetKey={state.n ?? 0} /></div>
          </section>
        )}

        <FormError error={state.error} n={state.n} focus={!state.errors || Object.keys(state.errors).length === 0} />
        <div className="sticky bottom-0 z-20 -mx-4 flex gap-3 border-t bg-background/95 px-4 sm:-mx-6 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0 md:px-0 md:backdrop-blur-none" data-testid="post-actions">
          <Button type="submit" variant="outline" disabled={pending} className="h-11 flex-1 md:h-9 md:flex-none" onClick={() => setIntent("preview")}>Preview</Button>
          {state.preview && (
            <Button
              type="button"
              disabled={pending}
              className="h-11 flex-1 md:h-9 md:flex-none"
              onClick={() => setConfirm(String(new FormData(formRef.current!).get("title") ?? v.title ?? "this role"))}
            >
              {pending ? "Publishing…" : "Publish"}
            </Button>
          )}
        </div>
      </form>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogTitle>Publish &lsquo;{confirm}&rsquo;?</AlertDialogTitle>
          <AlertDialogDescription>{goesLive ? "It goes live now." : "It goes to review first, usually within 24 hours."}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setIntent("publish"); formRef.current?.requestSubmit(); }}>Publish</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
