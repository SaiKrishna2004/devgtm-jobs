import type { Filters } from "@/lib/jobs";

/** Build a "/?..." URL from filters plus a patch. Any change except page resets to page 1. */
export function href(f: Filters, patch: Partial<Filters> = {}): string {
  const n = { ...f, ...patch };
  if (!("page" in patch)) n.page = 1;
  const p = new URLSearchParams();
  if (n.q) p.set("q", n.q);
  if (n.family.length) p.set("family", n.family.join(","));
  if (n.region.length) p.set("region", n.region.join(","));
  if (n.workplace.length) p.set("workplace", n.workplace.join(","));
  if (n.category.length) p.set("category", n.category.join(","));
  if (n.country.length) p.set("country", n.country.join(","));
  if (n.level.length) p.set("level", n.level.join(","));
  if (n.years.length) p.set("years", n.years.join(","));
  if (n.minpay) p.set("minpay", String(n.minpay));
  if (n.basis) p.set("basis", n.basis);
  if (n.nopay && (n.minpay || n.basis)) p.set("nopay", "1");
  if (n.founding) p.set("founding", "1");
  if (n.salary) p.set("salary", "1");
  if (n.company) p.set("company", n.company);
  if (n.posted) p.set("posted", n.posted);
  if (n.sort !== "newest") p.set("sort", n.sort);
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return s ? `/?${s}` : "/";
}

/** Everything cleared (search text included) but the chosen sort is kept. */
export const CLEARED: Partial<Filters> = { q: "", family: [], region: [], workplace: [], category: [], country: [], level: [], years: [], minpay: 0, basis: "", nopay: false, company: "", posted: "", founding: false, salary: false };

/** How many options are selected (shown as "Filters (2)"). Search text and Date posted have their own visible controls, so they are not counted. */
export function activeCount(f: Filters): number {
  return f.family.length + f.region.length + f.workplace.length + f.category.length + f.country.length + f.level.length + f.years.length + (f.minpay ? 1 : 0) + (f.basis ? 1 : 0) + (f.company ? 1 : 0) + (f.founding ? 1 : 0) + (f.salary ? 1 : 0);
}

/** True when anything narrows the list (search included). */
export const isFiltered = (f: Filters) => activeCount(f) > 0 || !!f.q || !!f.posted;
