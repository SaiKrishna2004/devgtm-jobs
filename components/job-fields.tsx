"use client";

import { Field, fieldProps } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { FAMILY_LABELS, WORKPLACE_LABELS } from "@/lib/format";
import { FAMILIES, WORKPLACES } from "@/lib/post-schema";

const sel = "flex h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive md:h-9 md:text-sm";
const inp = "h-11 text-base aria-[invalid=true]:border-destructive md:h-9 md:text-sm";

/** The job fields, shared by Post and Edit so both follow the same rules: * required, (optional), inline errors. */
export function JobFields({ v, errors }: { v: Record<string, string>; errors: Record<string, string> }) {
  return (
    <>
      <Field id="title" label="Job title" required error={errors.title}>
        <Input {...fieldProps("title", errors.title)} className={inp} maxLength={140} defaultValue={v.title} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="role_family" label="Role family" required error={errors.role_family}>
          <select {...fieldProps("role_family", errors.role_family)} defaultValue={v.role_family ?? ""} className={sel}>
            <option value="" disabled>Choose…</option>
            {FAMILIES.map((f) => <option key={f} value={f}>{FAMILY_LABELS[f]}</option>)}
          </select>
        </Field>
        <Field id="workplace" label="Workplace" required error={errors.workplace}>
          <select {...fieldProps("workplace", errors.workplace)} defaultValue={v.workplace ?? ""} className={sel}>
            <option value="" disabled>Choose…</option>
            {WORKPLACES.map((w) => <option key={w} value={w}>{WORKPLACE_LABELS[w]}</option>)}
          </select>
        </Field>
      </div>
      <Field id="location" label="Location" required error={errors.location}>
        <Input {...fieldProps("location", errors.location)} className={inp} maxLength={200} placeholder="Berlin, Germany or Remote (US)" defaultValue={v.location} />
      </Field>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Yearly salary <span className="font-normal text-muted-foreground">(optional)</span></legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Input {...fieldProps("salary_min", errors.salary_min)} aria-label="Salary minimum" className={inp} inputMode="numeric" placeholder="Min" defaultValue={v.salary_min} /></div>
          <div><Input {...fieldProps("salary_max", errors.salary_max)} aria-label="Salary maximum" className={inp} inputMode="numeric" placeholder="Max" defaultValue={v.salary_max} /></div>
          <div><Input {...fieldProps("salary_currency", errors.salary_currency)} aria-label="Currency" className={inp} maxLength={3} placeholder="USD" defaultValue={v.salary_currency} /></div>
        </div>
        {(errors.salary_min || errors.salary_max || errors.salary_currency) && (
          <p className="text-sm text-destructive">{errors.salary_min ?? errors.salary_max ?? errors.salary_currency}</p>
        )}
      </fieldset>
      <Field id="description" label="Description" required error={errors.description} hint='Plain text. Blank line = new paragraph, "- " = bullet, "## " = heading.'>
        <textarea
          {...fieldProps("description", errors.description, "x")}
          aria-describedby={errors.description ? "description-error" : "description-hint"}
          rows={12}
          maxLength={12000}
          defaultValue={v.description}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-base leading-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive md:text-sm"
        />
      </Field>
    </>
  );
}
