"use client";

import { useActionState, useState } from "react";
import { completeWelcome } from "@/app/account/actions";
import { FormError } from "@/components/form-error";
import { useFocusFirstError } from "@/components/form-field";
import { ProfileFields } from "@/components/profile-fields";
import { Button } from "@/components/ui/button";
import type { Intent } from "@/lib/profile";

export function WelcomeForm({ next, defaults, countries, company, freeMail, emailDomain }: {
  next: string; defaults: Record<string, string>; countries: string[]; company: string | null; freeMail: boolean; emailDomain: string;
}) {
  const [state, action, pending] = useActionState(completeWelcome, {});
  const v = { ...defaults, ...(state.fields ?? {}) };
  const errors = state.errors ?? {};
  const [intent, setIntent] = useState<Intent | "">((defaults.intent as Intent) || "");
  useFocusFirstError(state.n, Object.keys(errors).length > 0);
  const hiring = intent === "hirer" || intent === "both";
  return (
    <form key={state.n ?? 0} action={action} noValidate className="space-y-5" data-testid="welcome-form">
      <input type="hidden" name="next" value={next} />
      <p className="text-sm text-muted-foreground"><span className="text-destructive">*</span> required</p>
      <ProfileFields v={v} errors={errors} countries={countries} intent={intent} onIntent={setIntent} />
      {hiring && (
        <p role="note" className="rounded-lg border bg-muted/40 p-3 text-sm" data-testid="hirer-note">
          {freeMail
            ? `You're signed in with a personal email (${emailDomain}), so roles you post go to review before they appear. Sign in with your company email to publish instantly.`
            : company
              ? `We found your company: ${company}. Roles you post for it go live straight away.`
              : `We don't list a company for ${emailDomain} yet. Your first post creates it and goes to review.`}
        </p>
      )}
      <FormError error={state.error} n={state.n} focus={!state.errors || Object.keys(state.errors).length === 0} />
      <Button type="submit" disabled={pending} className="h-11 w-full sm:w-auto md:h-9">{pending ? "Saving…" : "Continue"}</Button>
    </form>
  );
}
