import { z } from "zod";
import { BASIS_LABELS, LEVEL_LABELS, YEARS_LABELS } from "@/lib/feed-filters";
import { FAMILY_LABELS, REGION_LABELS, WORKPLACE_LABELS } from "@/lib/format";
import { parseFilters, type Filters } from "@/lib/jobs";
import { POSTED_LABELS, SORT_LABELS } from "@/lib/feed-sort";
import { filtersToParams, href } from "@/lib/url";

export const MAX_SAVED_SEARCHES = 20;

export const nameSchema = z.string().trim().min(1, "Give it a name").max(60, "Keep the name under 60 characters");

/** Params as stored: a flat object of short strings (the same keys as the feed URL). Anything else is rejected. */
const paramsSchema = z.record(z.string().max(40), z.string().max(300)).refine((o) => Object.keys(o).length <= 20, "too many keys");

/** Filters -> the JSON we store. The page number never belongs to a saved search. */
export const filtersToJson = (f: Filters): Record<string, string> => filtersToParams({ ...f, page: 1 });

/**
 * Stored JSON (or anything else) -> validated Filters. Goes through the SAME parser as the feed URL, so unknown keys and
 * bad values are dropped, lists are capped and nothing raw ever reaches a query. Returns null if it is not an object of strings.
 */
export function jsonToFilters(json: unknown): Filters | null {
  const ok = paramsSchema.safeParse(json);
  return ok.success ? { ...parseFilters(ok.data), page: 1 } : null;
}

/** Does this save anything worth saving? (a search with no filter, no text and the default sort is just "everything") */
export const isSavable = (f: Filters) => Object.keys(filtersToJson(f)).length > 0;

export const openHref = (f: Filters) => href({ ...f, page: 1 });

/** A name to prefill: "Sales · United States · $100k+". */
export function suggestName(f: Filters): string {
  const bits = [...f.family.map((v) => FAMILY_LABELS[v] ?? v), ...f.country, ...(f.q ? [`“${f.q}”`] : []), ...(f.minpay ? [`$${f.minpay}k+`] : []), ...f.level.map((v) => LEVEL_LABELS[v as keyof typeof LEVEL_LABELS] ?? v)];
  return (bits.slice(0, 3).join(" · ") || "My search").slice(0, 60);
}

/** Short human description of every active filter, for the Searches list. */
export function describeFilters(f: Filters): string[] {
  const out: string[] = [];
  if (f.q) out.push(`“${f.q}”`);
  out.push(...f.family.map((v) => FAMILY_LABELS[v] ?? v), ...f.country.map((c) => (c === "Anywhere" ? "Anywhere (remote)" : c)), ...f.region.map((v) => REGION_LABELS[v] ?? v), ...f.workplace.map((v) => WORKPLACE_LABELS[v] ?? v));
  out.push(...f.level.map((v) => LEVEL_LABELS[v as keyof typeof LEVEL_LABELS] ?? v), ...f.years.map((v) => YEARS_LABELS[v as keyof typeof YEARS_LABELS] ?? v), ...f.category);
  if (f.minpay) out.push(`$${f.minpay}k+`);
  if (f.basis) out.push(`${BASIS_LABELS[f.basis]} pay`);
  if (f.company) out.push(f.company);
  if (f.founding) out.push("Founding roles");
  if (f.salary) out.push("Salary shown");
  if (f.posted) out.push(POSTED_LABELS[f.posted]);
  if (f.sort !== "newest") out.push(`Sorted by ${SORT_LABELS[f.sort].toLowerCase()}`);
  return out;
}
