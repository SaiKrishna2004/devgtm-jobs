"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import { BASIS_LABELS, LEVEL_HINTS, PAY_PRESETS, type Basis, type Level } from "@/lib/feed-filters";
import type { Feed, Filters, Option } from "@/lib/jobs";
import { activeCount, CLEARED, href } from "@/lib/url";
import { cn } from "@/lib/utils";

type ListField = "family" | "region" | "workplace" | "category" | "country" | "level" | "years";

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
            <label key={o.value} htmlFor={id} title={field === "level" ? LEVEL_HINTS[o.value as Level] : undefined} className={cn(row, on && selected)}>
              <Checkbox id={id} checked={on} onCheckedChange={() => toggle(field, o.value)} onClick={stop} className="size-[18px] rounded-[4px] lg:size-4" />
              <span className="truncate">{o.label}</span>
              <Count n={o.count} />
            </label>
          );
        })}
      </fieldset>
    );
  };

  // Country: searchable multi-select with counts. Selected countries stay listed even when another filter makes their count 0.
  const [cq, setCq] = useState("");
  const countryGroup = () => {
    const opts = [...facets.country, ...f.country.filter((v) => !facets.country.some((o) => o.value === v)).map((v) => ({ value: v, label: v === "Anywhere" ? "Anywhere (remote)" : v, count: 0 }))];
    if (opts.length === 0) return null;
    const shown = opts.filter((o) => o.label.toLowerCase().includes(cq.trim().toLowerCase()));
    return (
      <fieldset>
        <Legend>Country</Legend>
        <div className="px-2 pb-1">
          <label htmlFor={`${idPrefix}-country-q`} className="sr-only">Search countries</label>
          <input
            id={`${idPrefix}-country-q`}
            type="search"
            value={cq}
            onChange={(e) => setCq(e.target.value)}
            maxLength={40}
            placeholder="Search countries"
            className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8"
          />
        </div>
        <div className="max-h-56 overflow-y-auto overscroll-contain" role="group" aria-label="Countries">
          {shown.length === 0 && <p className="px-2 py-2 text-sm text-muted-foreground">No country matches “{cq.trim()}”.</p>}
          {shown.map((o) => {
            const on = f.country.includes(o.value);
            const id = `${idPrefix}-country-${o.value.replace(/\W+/g, "-")}`;
            return (
              <label key={o.value} htmlFor={id} className={cn(row, on && selected)}>
                <Checkbox id={id} checked={on} onCheckedChange={() => toggle("country", o.value)} onClick={stop} className="size-[18px] rounded-[4px] lg:size-4" />
                <span className="truncate">{o.label}</span>
                <Count n={o.count} />
              </label>
            );
          })}
        </div>
      </fieldset>
    );
  };

  const pill = "inline-flex h-11 min-w-11 items-center justify-center rounded-md border px-3 text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring lg:h-8";
  const on = "border-brand bg-brand-soft font-medium text-foreground ring-1 ring-brand"; // text-foreground, not text-brand: AA on the soft background in both themes
  const payGroup = (
    <fieldset>
      <Legend>Pay</Legend>
      <div className="space-y-2 px-2">
        <div role="group" aria-label="Minimum pay" className="grid grid-cols-3 gap-1.5" title="Yearly pay, top of the range, in USD. Other currencies are converted at the latest daily rate, so they are approximate.">
          <button type="button" aria-pressed={f.minpay === 0} onClick={() => go({ minpay: 0 })} className={cn(pill, f.minpay === 0 && on)}>Any</button>
          {PAY_PRESETS.map((k) => (
            <button key={k} type="button" aria-pressed={f.minpay === k} onClick={() => go({ minpay: f.minpay === k ? 0 : k })} className={cn(pill, f.minpay === k && on)}>${k}k+</button>
          ))}
        </div>
        <p className="pt-1 text-xs text-muted-foreground">Pay basis</p>
        <div role="group" aria-label="Pay basis" className="flex gap-1.5" title="Base: roles that state base pay. OTE: on-target earnings (base plus commission). Either: all, including figures with no label.">
          {(["", "base", "ote"] as Basis[]).map((b) => (
            <button key={b || "either"} type="button" aria-pressed={f.basis === b} onClick={() => go({ basis: b })} className={cn(pill, "flex-1", f.basis === b && on)}>{BASIS_LABELS[b]}</button>
          ))}
        </div>
        {(f.minpay > 0 || f.basis !== "") && <p className="text-xs text-muted-foreground">Roles with no listed pay are hidden while this is on.</p>}
      </div>
    </fieldset>
  );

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

      {countryGroup()}
      {group("Role", "family", facets.family)}
      {group("Territory", "region", facets.region)}
      {group("Workplace", "workplace", facets.workplace)}
      {group("Level", "level", facets.level)}
      {group("Experience", "years", facets.years)}
      {payGroup}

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
