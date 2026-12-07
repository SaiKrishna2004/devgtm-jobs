"use client";

import { useActionState, useEffect, useState } from "react";
import { FormError } from "@/components/form-error";
import { Field, fieldProps, useFocusFirstError } from "@/components/form-field";
import { useToast } from "@/components/toaster";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendMagicLink } from "./actions";

const RESEND_SECONDS = 60;

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(sendMagicLink, {});
  const toast = useToast();
  // "form" shows the email field; after a successful send we show "Check your email" until the user chooses otherwise.
  const [view, setView] = useState<"form" | "sent">("form");
  const [email, setEmail] = useState("");
  const [left, setLeft] = useState(0);
  const [prefill, setPrefill] = useState("");
  useFocusFirstError(state.n, !!state.errors && Object.keys(state.errors).length > 0);

  useEffect(() => {
    if (!state.ok) return;
    const sentTo = state.fields?.email ?? "";
    setEmail(sentTo);
    setView("sent");
    setLeft(RESEND_SECONDS);
    toast({ title: `Link sent to ${sentTo}` });
  }, [state.ok, state.n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (view !== "sent" || left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [view, left]);

  if (view === "sent") {
    return (
      <div className="space-y-4" data-testid="check-email">
        <div role="status" className="rounded-lg border bg-muted/40 p-4">
          <h2 className="mb-1 font-semibold">Check your email</h2>
          <p className="mt-1 text-sm">We sent a sign-in link to <strong className="break-all">{email}</strong>. It works for 15 minutes.</p>
          <p className="mt-2 text-sm text-muted-foreground">Check your spam folder if it doesn&apos;t arrive in a minute.</p>
          <p className="mt-2 text-sm text-muted-foreground">Open the link in the same browser you&apos;ll use. Some mail apps open links in their own browser, where this one won&apos;t stay signed in.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <button
            type="button"
            disabled={left > 0}
            onClick={() => { setPrefill(email); setView("form"); }}
            className="inline-flex min-h-11 items-center underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60"
          >
            {left > 0 ? `Resend link in ${left}s` : "Resend link"}
          </button>
          <button type="button" onClick={() => { setEmail(""); setPrefill(""); setView("form"); }} className="inline-flex min-h-11 items-center underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  return (
    <form key={state.n ?? 0} action={action} noValidate className="space-y-4">
      <input type="hidden" name="next" value={next} />
            <Field id="email" label="Email" required error={state.errors?.email}>
        <Input {...fieldProps("email", state.errors?.email)} type="email" autoComplete="email" maxLength={254} placeholder="you@company.com" defaultValue={(!state.ok ? state.fields?.email : undefined) ?? prefill} className="h-11 text-base aria-[invalid=true]:border-destructive md:h-9 md:text-sm" />
      </Field>
      <TurnstileWidget resetKey={state.n ?? 0} />
      {/* A field-level error is already shown under the email field; the banner is for server errors only. */}
      <FormError error={state.errors ? undefined : state.error} n={state.n} />
      <Button type="submit" disabled={pending} className="h-11 w-full md:h-9">{pending ? "Sending…" : "Email me a sign-in link"}</Button>
      <p className="text-xs text-muted-foreground">Open the link in the same browser you&apos;ll use. Some mail apps open links in their own browser.</p>
    </form>
  );
}
