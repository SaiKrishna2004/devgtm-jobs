"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { useSaved } from "@/components/saved-provider";
import { useToast } from "@/components/toaster";
import { saveJob, unsaveJob } from "@/app/me/actions";

/**
 * Save / Saved. Signed out: goes to login and comes back here. A job you already track (applied, interviewing...)
 * shows as "Tracking" and is managed on My applications, so a stray click can't un-track it.
 * `variant="icon"` is the card button; `"full"` is the job page button.
 */
export function SaveButton({ jobId, title, variant = "icon" }: { jobId: string; title: string; variant?: "icon" | "full" }) {
  const { ready, signedIn, stages, set } = useSaved();
  const toast = useToast();
  const router = useRouter();
  const path = usePathname();
  const [busy, start] = useTransition();
  const [query] = useState(() => (typeof window === "undefined" ? "" : window.location.search));
  const stage = stages.get(jobId);
  const saved = stage === "saved";
  const tracking = !!stage && !saved;

  const click = () => {
    if (!signedIn) return router.push(`/login?next=${encodeURIComponent(path + query)}`);
    if (tracking) return router.push("/me/applications?tab=tracked");
    start(async () => {
      const wasSaved = saved;
      set(jobId, wasSaved ? null : "saved");                       // optimistic
      const r = wasSaved ? await unsaveJob(jobId) : await saveJob(jobId);
      if (!r.ok) {
        set(jobId, wasSaved ? "saved" : null);
        return toast({ title: r.limited ? "Too many changes this hour" : "Couldn't update your saved jobs", description: r.error ?? "Please try again.", variant: "error" });
      }
      toast({ title: wasSaved ? "Removed from saved" : "Saved", description: wasSaved ? undefined : "Find it under My applications." });
    });
  };

  const label = tracking ? "Tracking" : saved ? "Saved" : "Save";
  const aria = tracking ? `Tracking ${title}. Open My applications` : saved ? `Remove ${title} from saved jobs` : `Save ${title}`;
  // Three states, three looks: outline (not saved), filled violet (saved), check mark (tracking an application).
  const Icon = tracking
    ? <BookmarkCheck className="size-5 text-foreground" aria-hidden />
    : <Bookmark className={`size-5 ${saved ? "fill-current text-brand" : "text-muted-foreground group-hover/save:text-foreground"}`} aria-hidden />;
  const base = "group/save inline-flex items-center justify-center rounded-lg outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
  return variant === "icon" ? (
    <button type="button" onClick={click} disabled={busy || !ready} aria-pressed={saved} aria-label={aria} title={label} className={`${base} size-11`}>{Icon}</button>
  ) : (
    <button type="button" onClick={click} disabled={busy || !ready} aria-pressed={saved} aria-label={aria} className={`${base} min-h-11 w-11 shrink-0 gap-2 border px-0 text-sm font-medium sm:w-auto sm:px-3`}>{Icon}<span className="sr-only sm:not-sr-only">{label}</span></button>
  );
}
