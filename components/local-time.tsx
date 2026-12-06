"use client";

import { useEffect, useState } from "react";

const FMT = { dateStyle: "medium", timeStyle: "short" } as const;
const DATE = { day: "numeric", month: "short", year: "numeric" } as const;

/**
 * A full date shown in the VIEWER's time zone. The server cannot know it, so the first render says "UTC"
 * explicitly and the browser swaps in local time right after hydration. Relative times ("3h ago") don't need this.
 */
export function LocalTime({ iso, dateOnly = false, className }: { iso: string; dateOnly?: boolean; className?: string }) {
  const d = new Date(iso);
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    setLocal(d.toLocaleString("en-GB", dateOnly ? DATE : FMT));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso, dateOnly]);
  const utc = d.toLocaleString("en-GB", { ...(dateOnly ? DATE : FMT), timeZone: "UTC" }) + (dateOnly ? "" : " UTC");
  return <time dateTime={iso} className={className} title={local ? undefined : "UTC"} suppressHydrationWarning>{local ?? utc}</time>;
}
