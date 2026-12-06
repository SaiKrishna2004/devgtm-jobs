"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Shown when a query failed. Says so plainly (no database details) and offers a retry. */
export function QueryError({ what }: { what: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-6 py-10 text-center">
      <h2 className="text-base font-medium">We couldn’t load {what}</h2>
      <p className="mt-1 text-sm text-muted-foreground">This is a problem on our side, not an empty list. Nothing was lost.</p>
      <button
        type="button" disabled={busy} onClick={() => start(() => router.refresh())}
        className="mt-5 inline-flex h-11 items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 md:h-9"
      >
        {busy ? "Trying again…" : "Try again"}
      </button>
    </div>
  );
}
