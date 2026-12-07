"use client";

import { useEffect, useState } from "react";

const FMT = { dateStyle: "medium", timeStyle: "short" } as const;
const DATE = { day: "numeric", month: "short", year: "numeric" } as const;

/**
 * A full date shown in the VIEWER's time zone. The server cannot know it, so the first render says "UTC"
 * explicitly and the browser swaps in local time right after hydration. Relative times ("3h ago") don't need this.
 */
/** "today, 1:28 AM" / "yesterday, 1:28 AM" / "6 Dec, 1:28 AM" in the viewer's zone. */
export function relativeDayTime(d: Date, now: Date, locale = "en-US", timeZone?: string): string {
  const key = (x: Date) => x.toLocaleDateString("en-CA", { timeZone });
  const day = key(d) === key(now) ? "today" : key(d) === key(new Date(now.getTime() - 86_400_000)) ? "yesterday" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone });
  return `${day}, ${d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone })}`;
}

export function LocalTime({ iso, dateOnly = false, relative = false, className }: { iso: string; dateOnly?: boolean; relative?: boolean; className?: string }) {
  const d = new Date(iso);
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    setLocal(relative ? relativeDayTime(d, new Date()) : d.toLocaleString("en-GB", dateOnly ? DATE : FMT));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso, dateOnly, relative]);
  const utc = relative ? relativeDayTime(d, d, "en-US", "UTC").replace(/^today, /, "") + " UTC" : d.toLocaleString("en-GB", { ...(dateOnly ? DATE : FMT), timeZone: "UTC" }) + (dateOnly ? "" : " UTC");
  return <time dateTime={iso} className={className} title={local ? undefined : "UTC"} suppressHydrationWarning>{local ?? utc}</time>;
}
