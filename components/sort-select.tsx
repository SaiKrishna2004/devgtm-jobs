"use client";

import { useRouter } from "next/navigation";
import { ArrowDownUp } from "lucide-react";
import { SORTS, SORT_LABELS, type Sort } from "@/lib/feed-sort";
import type { Filters } from "@/lib/jobs";
import { href } from "@/lib/url";

export function SortSelect({ f }: { f: Filters }) {
  const router = useRouter();
  return (
    <div className="relative">
      <label htmlFor="sort" className="sr-only">Sort roles by</label>
      <ArrowDownUp aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <select
        id="sort"
        title="Highest salary compares base pay where a job lists it, otherwise OTE (on-target earnings)."
        value={f.sort}
        onChange={(e) => router.push(href(f, { sort: e.target.value as Sort }), { scroll: false })}
        className="h-11 w-full cursor-pointer appearance-none rounded-lg border bg-background pl-9 pr-8 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {SORTS.map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
      </select>
      <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">▾</span>
    </div>
  );
}
