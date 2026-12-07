import type { Filters } from "@/lib/jobs";

/** The URL parameters for a set of filters, as a plain object (only known keys, normalised values). */
export function filtersToParams(f: Filters): Record<string, string> {
  const p: Record<string, string> = {};
  if (f.q) p.q = f.q;
  if (f.family.length) p.family = f.family.join(",");
  if (f.region.length) p.region = f.region.join(",");
  if (f.workplace.length) p.workplace = f.workplace.join(",");
  if (f.category.length) p.category = f.category.join(",");
  if (f.country.length) p.country = f.country.join(",");
  if (f.level.length) p.level = f.level.join(",");
  if (f.years.length) p.years = f.years.join(",");
  if (f.minpay) p.minpay = String(f.minpay);
  if (f.basis) p.basis = f.basis;
  if (f.nopay && (f.minpay || f.basis)) p.nopay = "1";
  if (f.founding) p.founding = "1";
  if (f.salary) p.salary = "1";
  if (f.company) p.company = f.company;
  if (f.posted) p.posted = f.posted;
  if (f.sort !== "newest") p.sort = f.sort;
  if (f.page > 1) p.page = String(f.page);
  return p;
}

/** Build a "/?..." URL from filters plus a patch. Any change except page resets to page 1. */
export function href(f: Filters, patch: Partial<Filters> = {}, base = "/"): string {
  const n = { ...f, ...patch };
  if (!("page" in patch)) n.page = 1;
  if (base !== "/") n.company = "";   // a company page already says which company
  const s = new URLSearchParams(filtersToParams(n)).toString();
  return s ? `${base}?${s}` : base;
}

/** Everything cleared (search text included) but the chosen sort is kept. */
export const CLEARED: Partial<Filters> = { q: "", family: [], region: [], workplace: [], category: [], country: [], level: [], years: [], minpay: 0, basis: "", nopay: false, company: "", posted: "", founding: false, salary: false };

/** How many options are selected (shown as "Filters (2)"). Search text and Date posted have their own visible controls, so they are not counted. */
export function activeCount(f: Filters): number {
  return f.family.length + f.region.length + f.workplace.length + f.category.length + f.country.length + f.level.length + f.years.length + (f.minpay ? 1 : 0) + (f.basis ? 1 : 0) + (f.company ? 1 : 0) + (f.founding ? 1 : 0) + (f.salary ? 1 : 0);
}

/** True when anything narrows the list (search included). */
export const isFiltered = (f: Filters) => activeCount(f) > 0 || !!f.q || !!f.posted;
