"use client";

import { ChevronDown } from "lucide-react";
import { Field, fieldProps } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { INTENTS, INTENT_LABELS, type Intent } from "@/lib/profile";

const sel = "flex h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9 md:text-sm";
const inp = "h-11 text-base aria-[invalid=true]:border-destructive md:h-9 md:text-sm";

/** The profile fields shared by /welcome and /account. Values come back from the server on every result (the form remounts). */
export function ProfileFields({ v, errors, countries, intent, onIntent }: {
  v: Record<string, string | undefined>; errors: Record<string, string>; countries: string[]; intent: Intent | ""; onIntent: (i: Intent) => void;
}) {
  return (
    <>
      <Field id="full_name" label="Your name" required error={errors.full_name}>
        <Input {...fieldProps("full_name", errors.full_name)} className={inp} maxLength={120} autoComplete="name" defaultValue={v.full_name} />
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">I&apos;m here to <span className="font-normal text-muted-foreground">(optional)</span></legend>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
          {INTENTS.map((i) => (
            <label key={i} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring`}>
              <input type="radio" name="intent" value={i} checked={intent === i} onChange={() => onIntent(i)} className="size-4 accent-[hsl(var(--brand))]" />
              {INTENT_LABELS[i]}
            </label>
          ))}
        </div>
      </fieldset>

      <Field id="headline" label="Current title" error={errors.headline}>
        <Input {...fieldProps("headline", errors.headline)} className={inp} maxLength={100} autoComplete="organization-title" placeholder="Senior Account Executive" defaultValue={v.headline} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="country" label="Country" error={errors.country}>
          {/* A native select: type a few letters to jump to a country, and it is the best picker on a phone. */}
          <div className="relative">
            <select {...fieldProps("country", errors.country)} defaultValue={v.country ?? ""} autoComplete="country-name" className={`${sel} appearance-none pr-9 aria-[invalid=true]:border-destructive`}>
              <option value="">Not specified</option>
              {countries.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          </div>
        </Field>
        <Field id="linkedin_url" label="LinkedIn" error={errors.linkedin_url}>
          <Input {...fieldProps("linkedin_url", errors.linkedin_url)} className={inp} type="url" maxLength={300} placeholder="https://linkedin.com/in/you" defaultValue={v.linkedin_url} />
        </Field>
      </div>
    </>
  );
}
