import type { Filters } from "@/lib/jobs";

/** Build a "/?..." URL from filters plus a patch. Any change except page resets to page 1. */
export function href(f: Filters, patch: Partial<Filters> = {}): string {
  const n = { ...f, ...patch };
  if (!("page" in patch)) n.page = 1;
  const p = new URLSearchParams();
  if (n.q) p.set("q", n.q);
  if (n.family) p.set("family", n.family);
  if (n.region) p.set("region", n.region);
  if (n.workplace) p.set("workplace", n.workplace);
  if (n.founding) p.set("founding", "1");
  if (n.salary) p.set("salary", "1");
  if (n.category) p.set("category", n.category);
  if (n.company) p.set("company", n.company);
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return s ? `/?${s}` : "/";
}

export function activeCount(f: Filters): number {
  return [f.family, f.region, f.workplace, f.category, f.company].filter(Boolean).length + (f.founding ? 1 : 0) + (f.salary ? 1 : 0);
}
