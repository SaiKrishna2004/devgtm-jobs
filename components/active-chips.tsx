import Link from "next/link";
import { X } from "lucide-react";
import { BASIS_LABELS, LEVEL_LABELS, YEARS_LABELS } from "@/lib/feed-filters";
import { POSTED_LABELS } from "@/lib/feed-sort";
import { FAMILY_LABELS, REGION_LABELS, WORKPLACE_LABELS } from "@/lib/format";
import type { Filters } from "@/lib/jobs";
import { CLEARED, href, isFiltered } from "@/lib/url";

/** One removable chip per active filter, plus "Clear all". Plain links, so they work before JavaScript loads. */
export function ActiveChips({ f, companyName }: { f: Filters; companyName: string | null }) {
  if (!isFiltered(f)) return null;
  const chips: { key: string; label: string; to: string }[] = [];
  if (f.q) chips.push({ key: "q", label: `“${f.q}”`, to: href(f, { q: "" }) });
  for (const v of f.family) chips.push({ key: `family-${v}`, label: FAMILY_LABELS[v] ?? v, to: href(f, { family: f.family.filter((x) => x !== v) }) });
  for (const v of f.region) chips.push({ key: `region-${v}`, label: REGION_LABELS[v] ?? v, to: href(f, { region: f.region.filter((x) => x !== v) }) });
  for (const v of f.workplace) chips.push({ key: `wp-${v}`, label: WORKPLACE_LABELS[v] ?? v, to: href(f, { workplace: f.workplace.filter((x) => x !== v) }) });
  for (const v of f.category) chips.push({ key: `cat-${v}`, label: v, to: href(f, { category: f.category.filter((x) => x !== v) }) });
  for (const v of f.country) chips.push({ key: `country-${v}`, label: v === "Anywhere" ? "Anywhere (remote)" : v, to: href(f, { country: f.country.filter((x) => x !== v) }) });
  for (const v of f.level) chips.push({ key: `level-${v}`, label: LEVEL_LABELS[v as keyof typeof LEVEL_LABELS] ?? v, to: href(f, { level: f.level.filter((x) => x !== v) }) });
  for (const v of f.years) chips.push({ key: `years-${v}`, label: YEARS_LABELS[v as keyof typeof YEARS_LABELS] ?? v, to: href(f, { years: f.years.filter((x) => x !== v) }) });
  if (f.minpay) chips.push({ key: "minpay", label: `$${f.minpay}k+`, to: href(f, { minpay: 0 }) });
  if (f.basis) chips.push({ key: "basis", label: `${BASIS_LABELS[f.basis]} pay`, to: href(f, { basis: "" }) });
  if (f.nopay && (f.minpay || f.basis)) chips.push({ key: "nopay", label: "Incl. roles with no pay", to: href(f, { nopay: false }) });
  if (f.company) chips.push({ key: "company", label: companyName ?? f.company, to: href(f, { company: "" }) });
  if (f.posted) chips.push({ key: "posted", label: POSTED_LABELS[f.posted], to: href(f, { posted: "" }) });
  if (f.founding) chips.push({ key: "founding", label: "Founding roles", to: href(f, { founding: false }) });
  if (f.salary) chips.push({ key: "salary", label: "Salary shown", to: href(f, { salary: false }) });

  return (
    <ul aria-label="Active filters" className="-mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" data-testid="chips">
      {chips.map((c) => (
        <li key={c.key} className="shrink-0">
          <Link
            href={c.to}
            scroll={false}
            aria-label={`Remove filter: ${c.label}`}
            className="relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border bg-brand-soft px-3 text-[13px] text-brand outline-none before:absolute before:inset-x-0 before:-inset-y-1.5 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            {c.label}
            <X className="size-3.5" aria-hidden />
          </Link>
        </li>
      ))}
      <li className="shrink-0">
        <Link href={href(f, CLEARED)} scroll={false} className="relative inline-flex h-8 items-center whitespace-nowrap px-2 text-[13px] underline underline-offset-4 outline-none before:absolute before:inset-x-0 before:-inset-y-1.5 focus-visible:ring-2 focus-visible:ring-ring">
          Clear all
        </Link>
      </li>
    </ul>
  );
}
