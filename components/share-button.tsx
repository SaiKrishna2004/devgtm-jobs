"use client";

import { Link2 } from "lucide-react";
import { useToast } from "@/components/toaster";

/** Copies this page's address (without tracking params) and says so. */
export function ShareButton({ title }: { title: string }) {
  const toast = useToast();
  return (
    <button
      type="button"
      aria-label={`Copy link to ${title}`}
      onClick={async () => {
        const url = `${window.location.origin}${window.location.pathname}`;
        try {
          await navigator.clipboard.writeText(url);
          toast({ title: "Link copied", description: "Paste it anywhere to share this role." });
        } catch {
          toast({ title: "Couldn't copy the link", description: "Copy it from your browser's address bar.", variant: "error" });
        }
      }}
      className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-lg border px-0 text-sm font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:px-3"
    >
      <Link2 className="size-5 text-muted-foreground" aria-hidden />
      <span className="sr-only sm:not-sr-only">Share</span>
    </button>
  );
}
