"use client";

import { useRouter } from "next/navigation";
import { ArrowDownUp, CalendarClock } from "lucide-react";
import { POSTED, POSTED_LABELS, SORT_CHOICES, SORT_LABELS, type Posted, type Sort } from "@/lib/feed-sort";
import type { Filters } from "@/lib/jobs";
import { href } from "@/lib/url";

const base =
  "h-11 w-full cursor-pointer appearance-none rounded-lg border bg-background pl-3 pr-6 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring sm:pl-9 sm:pr-8 sm:text-sm";

function Select({ id, label, icon, value, onChange, title, children }: { id: string; label: string; icon: React.ReactNode; value: string; onChange: (v: string) => void; title?: string; children: React.ReactNode }) {
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">{label}</label>
      <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 hidden -translate-y-1/2 text-muted-foreground sm:block">{icon}</span>
      <select id={id} value={value} title={title} onChange={(e) => onChange(e.target.value)} className={base}>{children}</select>
      <span aria-hidden className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs sm:right-3 text-muted-foreground">▾</span>
    </div>
  );
}

/** How to order the list. "Highest pay" compares yearly USD (base where a role lists it, otherwise OTE). */
export function SortSelect({ f, base = "/" }: { f: Filters; base?: string }) {
  const router = useRouter();
  const choices: readonly Sort[] = SORT_CHOICES.includes(f.sort) ? SORT_CHOICES : [...SORT_CHOICES, f.sort];
  return (
    <Select
      id="sort"
      label="Sort roles by"
      icon={<ArrowDownUp className="size-4" />}
      value={f.sort}
      title="Highest pay compares yearly pay in USD: base where a role lists it, otherwise OTE. Other currencies are converted at the latest daily rate (approx.)."
      onChange={(v) => router.push(href(f, { sort: v as Sort }, base), { scroll: false })}
    >
      {choices.map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
    </Select>
  );
}

/** How recent. Separate from Filters: it is a window on time, not a property of the role. */
export function PostedSelect({ f, base = "/" }: { f: Filters; base?: string }) {
  const router = useRouter();
  return (
    <Select
      id="posted"
      label="Date posted"
      icon={<CalendarClock className="size-4" />}
      value={f.posted}
      onChange={(v) => router.push(href(f, { posted: v as Posted }, base), { scroll: false })}
    >
      <option value="">Any date</option>
      {POSTED.map((p) => <option key={p} value={p}>{POSTED_LABELS[p]}</option>)}
    </Select>
  );
}
