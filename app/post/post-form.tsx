"use client";

import { useActionState, useRef } from "react";
import { FormError } from "@/components/form-error";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FAMILY_LABELS, WORKPLACE_LABELS } from "@/lib/format";
import { FAMILIES, WORKPLACES } from "@/lib/post-schema";
import { submitJob, type PostState } from "./actions";

export type CompanyChoice = { id: string; name: string; domain: string; verified: boolean };

const sel = "flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function PostForm({ companies, emailDomain }: { companies: CompanyChoice[]; emailDomain: string }) {
  const [state, action, pending] = useActionState<PostState, FormData>(submitJob, {});
  const v = state.fields ?? {};
  const matched = companies.find((c) => c.verified);
  const intent = useRef<HTMLInputElement>(null);

  // React 19 resets a form after every action and select defaults do not follow defaultValue, which blanked
  // role_family / workplace after Preview. Remounting on each result restores every field from state.fields.
  return (
    <form key={state.n ?? 0} action={action} noValidate className="space-y-5" data-testid="post-form">
      <input ref={intent} type="hidden" name="intent" defaultValue="preview" />
      {/* Company */}
      {companies.length > 0 ? (
        <div className="space-y-1.5">
          <Label htmlFor="company_id">Company</Label>
          <select id="company_id" name="company_id" defaultValue={v.company_id ?? companies[0].id} className={sel}>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.domain})</option>)}
          </select>
          <p className="text-xs text-muted-foreground">
            {matched ? `Your email matches ${matched.domain}, so this posts straight away.` : "Posts for your company wait in our review queue before going live."}
          </p>
        </div>
      ) : (
        <fieldset className="space-y-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">Your company</legend>
          <p className="text-xs text-muted-foreground">We don&apos;t list {emailDomain} yet. Posts wait in our review queue.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="name">Name</Label><Input id="name" name="name" required maxLength={100} defaultValue={v.name} /></div>
            <div className="space-y-1.5"><Label htmlFor="domain">Domain</Label><Input id="domain" name="domain" required maxLength={100} placeholder="acme.dev" defaultValue={v.domain ?? emailDomain} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="website">Website (optional)</Label><Input id="website" name="website" type="url" maxLength={200} placeholder="https://acme.dev" defaultValue={v.website} /></div>
        </fieldset>
      )}

      {/* Job */}
      <div className="space-y-1.5"><Label htmlFor="title">Job title</Label><Input id="title" name="title" required minLength={3} maxLength={140} defaultValue={v.title} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="role_family">Role family</Label>
          <select id="role_family" name="role_family" required defaultValue={v.role_family ?? ""} className={sel}>
            <option value="" disabled>Choose…</option>
            {FAMILIES.map((f) => <option key={f} value={f}>{FAMILY_LABELS[f]}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="workplace">Workplace</Label>
          <select id="workplace" name="workplace" required defaultValue={v.workplace ?? ""} className={sel}>
            <option value="" disabled>Choose…</option>
            {WORKPLACES.map((w) => <option key={w} value={w}>{WORKPLACE_LABELS[w]}</option>)}
          </select>
        </div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="location">Location</Label><Input id="location" name="location" required maxLength={200} placeholder="Berlin, Germany or Remote (US)" defaultValue={v.location} /></div>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-1.5 text-sm font-medium">Yearly salary (optional)</legend>
        <Input name="salary_min" inputMode="numeric" placeholder="Min" aria-label="Salary minimum" defaultValue={v.salary_min} />
        <Input name="salary_max" inputMode="numeric" placeholder="Max" aria-label="Salary maximum" defaultValue={v.salary_max} />
        <Input name="salary_currency" maxLength={3} placeholder="USD" aria-label="Currency" defaultValue={v.salary_currency} />
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="description">Description</Label>
        <textarea id="description" name="description" required minLength={50} maxLength={12000} rows={12} defaultValue={v.description}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-6 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        <p className="text-xs text-muted-foreground">Plain text. Blank line = new paragraph. Start a line with &quot;- &quot; for a bullet, &quot;## &quot; for a heading.</p>
      </div>

      {state.preview && (
        <section aria-labelledby="pv" className="rounded-lg border p-4">
          <h2 id="pv" className="text-sm font-medium">Preview</h2>
          <p className="mt-1 text-lg font-semibold">{v.title}</p>
          <div className="job-desc mt-3 max-w-[68ch] text-[15px] leading-7" dangerouslySetInnerHTML={{ __html: state.preview }} />
          <div className="mt-4 space-y-3 border-t pt-4">
            <TurnstileWidget resetKey={state.n ?? 0} />
          </div>
        </section>
      )}

      <FormError error={state.error} n={state.n} />
      <div className="flex gap-3">
        <Button type="submit" variant="outline" disabled={pending} onClick={() => { if (intent.current) intent.current.value = "preview"; }}>Preview</Button>
        {state.preview && <Button type="submit" disabled={pending} onClick={() => { if (intent.current) intent.current.value = "publish"; }}>{pending ? "Publishing…" : "Publish"}</Button>}
      </div>
    </form>
  );
}
