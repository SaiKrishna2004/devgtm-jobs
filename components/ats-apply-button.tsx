"use client";

import { possessive } from "@/lib/format";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { logApplyClick, markApplied } from "@/app/jobs/[slug]/actions";

export function AtsApplyButton({ jobId, url, company }: { jobId: string; url: string; company: string }) {
  const [asked, setAsked] = useState(false);
  const [show, setShow] = useState(false);
  const [done, setDone] = useState<null | "saved" | "anon" | "no">(null);

  // After the click, ask once when the visitor comes back to this tab.
  useEffect(() => {
    if (!asked) return;
    const onBack = () => { if (document.visibilityState === "visible") setShow(true); };
    document.addEventListener("visibilitychange", onBack);
    return () => document.removeEventListener("visibilitychange", onBack);
  }, [asked]);

  return (
    <div>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => { setAsked(true); void logApplyClick(jobId); }}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:w-auto md:max-w-sm"
      >
        <span className="truncate">Apply on {possessive(company)} site</span> <ExternalLink className="size-4 shrink-0" aria-hidden />
      </a>
      <p className="mt-1.5 text-center text-xs text-muted-foreground">Opens {possessive(company)} own careers page in a new tab.</p>
      {show && done === null && (
        <div role="status" className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3 text-sm shadow-sm">
          <span>Did you apply?</span>
          <button className="font-medium underline underline-offset-4" onClick={async () => { const r = await markApplied(jobId); setDone(r.saved ? "saved" : "anon"); }}>Yes</button>
          <button className="text-muted-foreground underline underline-offset-4" onClick={() => setDone("no")}>Not yet</button>
        </div>
      )}
      {done === "saved" && <p role="status" className="mt-3 text-sm">Added to <Link href="/me/jobs?tab=tracked" className="underline underline-offset-4">My jobs</Link> as Applied. You can move it along there.</p>}
      {done === "anon" && <p role="status" className="mt-3 text-sm"><Link href="/login" className="underline underline-offset-4">Sign in</Link> to keep track of where you&apos;ve applied.</p>}
    </div>
  );
}
