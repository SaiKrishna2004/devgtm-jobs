"use client";

import { useActionState } from "react";
import { updateJob } from "@/app/dashboard/actions";
import { FormError } from "@/components/form-error";
import { useFocusFirstError } from "@/components/form-field";
import { JobFields } from "@/components/job-fields";
import { Button } from "@/components/ui/button";

export function EditForm({ id, initial }: { id: string; initial: Record<string, string> }) {
  const [state, action, pending] = useActionState(updateJob, {});
  const v = state.fields ?? initial;
  const errors = state.errors ?? {};
  useFocusFirstError(state.n, Object.keys(errors).length > 0);
  return (
    <form key={state.n ?? 0} action={action} noValidate className="space-y-5">
      <p className="text-sm text-muted-foreground"><span className="text-destructive">*</span> required</p>
      <input type="hidden" name="id" value={id} />
      <JobFields v={v} errors={errors} />
      <FormError error={state.error} n={state.n} focus={!state.errors || Object.keys(state.errors).length === 0} />
      <Button type="submit" disabled={pending} className="h-11 md:h-9">{pending ? "Saving…" : "Save changes"}</Button>
    </form>
  );
}
