"use client";

import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendMagicLink } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(sendMagicLink, {});
  if (state.ok) {
    return <p role="status" className="rounded-lg border bg-muted/40 p-4 text-sm">{state.message}</p>;
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div className="space-y-1.5">
        <Label htmlFor="email">Work or personal email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@company.com" />
      </div>
      <TurnstileWidget resetKey={state.n ?? 0} />
      <FormError error={state.error} n={state.n} />
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Sending…" : "Email me a sign-in link"}</Button>
    </form>
  );
}
