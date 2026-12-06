"use client";

import { useEffect } from "react";
import { Label } from "@/components/ui/label";

/** Label with a red * (required) or "(optional)", the control, and an inline error under it. */
export function Field({ id, label, required, error, hint, children }: { id: string; label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}{" "}
        {required ? <span aria-hidden className="text-destructive">*</span> : <span className="font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Props that wire a control to its error text for screen readers. */
export const fieldProps = (id: string, error?: string, hint?: string) => ({
  id,
  name: id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
});

/** After every result, move focus to the first invalid field (and scroll to it). */
export function useFocusFirstError(formKey: unknown, hasErrors: boolean) {
  useEffect(() => {
    if (!hasErrors) return;
    const el = document.querySelector<HTMLElement>('[aria-invalid="true"]');
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [formKey, hasErrors]);
}
