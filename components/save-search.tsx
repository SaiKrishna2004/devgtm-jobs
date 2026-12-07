"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { BookmarkPlus } from "lucide-react";
import { saveSearch } from "@/app/me/actions";
import { useSaved } from "@/components/saved-provider";
import { useToast } from "@/components/toaster";

/**
 * "Save this search": names the current filters and sort and keeps them (max 20) under My applications > Searches.
 * Signed-out visitors get a sign-in link instead. `params` are the feed URL keys; the server re-parses them.
 */
export function SaveSearch({ params, suggested, next }: { params: Record<string, string>; suggested: string; next: string }) {
  const { ready, signedIn } = useSaved();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(suggested);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const trigger = "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-[13px] text-brand underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8";
  if (!ready) return null;
  if (!signedIn) return <Link href={`/login?next=${encodeURIComponent(next)}`} className={trigger}><BookmarkPlus className="size-4" aria-hidden />Sign in to save this search</Link>;
  if (!open) {
    return <button type="button" onClick={() => { setName(suggested); setErr(null); setOpen(true); }} className={trigger}><BookmarkPlus className="size-4" aria-hidden />Save this search</button>;
  }
  return (
    <form
      className="flex w-full scroll-mt-24 flex-wrap items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveSearch(name, params);
          if (!r.ok) return setErr(r.limited ? "Too many changes this hour. Try again later." : r.error ?? "That didn't work. Please try again.");
          toast({ title: "Search saved", description: "Find it under My applications, Searches." });
          setOpen(false);
        });
      }}
    >
      <label htmlFor="search-name" className="sr-only">Name this search</label>
      <input
        id="search-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus required
        aria-invalid={err ? true : undefined} aria-describedby={err ? "search-name-err" : undefined}
        className="h-11 min-w-0 basis-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:max-w-xs sm:basis-auto sm:flex-1"
      />
      <button type="submit" disabled={busy} className="h-11 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:h-9">{busy ? "Saving…" : "Save"}</button>
      <button type="button" onClick={() => setOpen(false)} className="h-11 rounded-lg border px-4 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:h-9">Cancel</button>
      {err && <p id="search-name-err" role="alert" className="basis-full text-sm text-destructive">{err}</p>}
    </form>
  );
}
