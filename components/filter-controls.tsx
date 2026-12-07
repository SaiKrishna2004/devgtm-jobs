"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import type { Feed, Filters, Option } from "@/lib/jobs";
import { activeCount, CLEARED, href } from "@/lib/url";
import { cn } from "@/lib/utils";

type ListField = "family" | "region" | "workplace" | "category";

const row =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring lg:min-h-8 lg:py-1";
const selected = "bg-brand-soft font-medium text-brand";
// The checkbox sits inside its <label>; stop its own click from reaching the label, or WebKit toggles it twice.
const stop = (e: React.MouseEvent) => e.stopPropagation();
const Count = ({ n }: { n: number }) => <span className="ml-auto font-mono text-xs text-muted-foreground">{n}</span>;
const Legend = ({ children }: { children: React.ReactNode }) => (
  <legend className="mb-1 px-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">{children}</legend>
);

/** Filters as real checkboxes with counts. Every change is a URL change (back button, shareable links), page resets to 1. */
export function FilterControls({ f, facets, idPrefix, showClear = false }: { f: Filters; facets: Feed["facets"]; idPrefix: string; showClear?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (patch: Partial<Filters>) => start(() => router.push(href(f, patch), { scroll: false }));
  const toggle = (field: ListField, value: string) =>
    go({ [field]: f[field].includes(value) ? f[field].filter((v) => v !== value) : [...f[field], value] } as Partial<Filters>);

  // A plain function (not a component) so React does not remount the checkboxes on every render.
  const group = (title: string, field: ListField, options: Option[]) => {
    // Keep selected options visible even if another filter made their count 0.
    if (options.length === 0 && f[field].length === 0) return null;
    return (
      <fieldset key={field}>
        <Legend>{title}</Legend>
        {options.map((o) => {
          const on = f[field].includes(o.value);
          const id = `${idPrefix}-${field}-${o.value}`;
          return (
            <label key={o.value} htmlFor={id} className={cn(row, on && selected)}>
              <Checkbox id={id} checked={on} onCheckedChange={() => toggle(field, o.value)} onClick={stop} className="size-[18px] rounded-[4px] lg:size-4" />
              <span className="truncate">{o.label}</span>
              <Count n={o.count} />
            </label>
          );
        })}
      </fieldset>
    );
  };

  const n = activeCount(f);
  return (
    <div className={cn("space-y-5", pending && "opacity-70")} aria-busy={pending}>
      {showClear && (
        <div className="flex items-center justify-between px-2">
          <h2 className="text-sm font-medium">Filters</h2>
          {n > 0 && (
            <button type="button" onClick={() => go(CLEARED)} className="text-xs text-brand underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Clear all ({n})
            </button>
          )}
        </div>
      )}

      {group("Role", "family", facets.family)}

      <fieldset>
        <Legend>Posted within</Legend>
        {[{ value: "", label: "Any time", count: null as number | null }, ...facets.posted].map((o) => {
          const on = f.posted === o.value;
          const id = `${idPrefix}-posted-${o.value || "any"}`;
          return (
            <label key={o.value || "any"} htmlFor={id} className={cn(row, on && selected)}>
              <input
                id={id}
                type="radio"
                name={`${idPrefix}-posted`}
                checked={on}
                onChange={() => go({ posted: o.value as Filters["posted"] })}
                className="size-[18px] accent-brand lg:size-4"
              />
              <span>{o.label}</span>
              {o.count != null && <Count n={o.count} />}
            </label>
          );
        })}
      </fieldset>

      {group("Territory", "region", facets.region)}
      {group("Workplace", "workplace", facets.workplace)}

      <details open={f.category.length > 0} className="group">
        <summary className="mb-1 flex min-h-11 cursor-pointer list-none items-center px-2 text-xs font-medium uppercase tracking-wider text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0">
          Company category <span aria-hidden className="ml-1 group-open:hidden">+</span>
        </summary>
        {group("", "category", facets.category)}
      </details>

      <fieldset>
        <Legend>More</Legend>
        {([
          ["founding", "Founding roles only", facets.founding],
          ["salary", "Salary shown", facets.salary],
        ] as const).map(([key, label, count]) => {
          const id = `${idPrefix}-${key}`;
          return (
            <label key={key} htmlFor={id} title={key === "salary" ? "Jobs with a listed salary. Pay is base where the job lists it, otherwise OTE." : undefined} className={cn(row, f[key] && selected)}>
              <Checkbox id={id} checked={f[key]} onCheckedChange={(v) => go({ [key]: v === true } as Partial<Filters>)} onClick={stop} className="size-[18px] rounded-[4px] lg:size-4" />
              <span>{label}</span>
              <Count n={count} />
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}
