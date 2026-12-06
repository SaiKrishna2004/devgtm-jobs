"use client";

import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateJob } from "@/app/dashboard/actions";
import { FAMILY_LABELS, WORKPLACE_LABELS } from "@/lib/format";
import { FAMILIES, WORKPLACES } from "@/lib/post-schema";

const sel = "flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function EditForm({ id, initial }: { id: string; initial: Record<string, string> }) {
  const [state, action, pending] = useActionState(updateJob, {});
  const v = state.fields ?? initial;
  return (
    <form key={state.n ?? 0} action={action} noValidate className="space-y-5">
      <input type="hidden" name="id" value={id} />
      <div className="space-y-1.5"><Label htmlFor="title">Job title</Label><Input id="title" name="title" required minLength={3} maxLength={140} defaultValue={v.title} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="role_family">Role family</Label>
          <select id="role_family" name="role_family" defaultValue={v.role_family} className={sel}>{FAMILIES.map((f) => <option key={f} value={f}>{FAMILY_LABELS[f]}</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor="workplace">Workplace</Label>
          <select id="workplace" name="workplace" defaultValue={v.workplace} className={sel}>{WORKPLACES.map((w) => <option key={w} value={w}>{WORKPLACE_LABELS[w]}</option>)}</select></div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="location">Location</Label><Input id="location" name="location" required maxLength={200} defaultValue={v.location} /></div>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-1.5 text-sm font-medium">Yearly salary (optional)</legend>
        <Input name="salary_min" inputMode="numeric" placeholder="Min" aria-label="Salary minimum" defaultValue={v.salary_min} />
        <Input name="salary_max" inputMode="numeric" placeholder="Max" aria-label="Salary maximum" defaultValue={v.salary_max} />
        <Input name="salary_currency" maxLength={3} placeholder="USD" aria-label="Currency" defaultValue={v.salary_currency} />
      </fieldset>
      <div className="space-y-1.5"><Label htmlFor="description">Description</Label>
        <textarea id="description" name="description" required minLength={50} maxLength={12000} rows={14} defaultValue={v.description}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-6 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        <p className="text-xs text-muted-foreground">Plain text. Blank line = new paragraph, &quot;- &quot; = bullet, &quot;## &quot; = heading.</p></div>
      <FormError error={state.error} n={state.n} />
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
    </form>
  );
}
