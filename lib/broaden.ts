import { FAMILY_LABELS, WORKPLACE_LABELS } from "@/lib/format";
import { LEVEL_LABELS } from "@/lib/feed-filters";
import type { Filters } from "@/lib/jobs";

export type Broadener = { label: string; patch: Partial<Filters> };

/** One-click ways to widen a search that came back empty: one candidate per kind of filter that is on. The page counts each and keeps the best 3. */
export function broadeners(f: Filters): Broadener[] {
  const out: Broadener[] = [];
  if (f.minpay) out.push({ label: `Remove $${f.minpay}k+`, patch: { minpay: 0, basis: "", nopay: false } });
  if (f.posted) out.push({ label: "Any date", patch: { posted: "" } });
  if (f.country.length) out.push({ label: "All countries", patch: { country: [] } });
  if (f.family.length) out.push({ label: f.family.length === 1 ? `Remove ${FAMILY_LABELS[f.family[0]] ?? f.family[0]}` : "All role types", patch: { family: [] } });
  if (f.workplace.length) out.push({ label: f.workplace.length === 1 ? `Remove ${WORKPLACE_LABELS[f.workplace[0]] ?? f.workplace[0]}` : "Any workplace", patch: { workplace: [] } });
  if (f.level.length) out.push({ label: f.level.length === 1 ? `Remove ${LEVEL_LABELS[f.level[0] as keyof typeof LEVEL_LABELS] ?? f.level[0]}` : "Any level", patch: { level: [] } });
  if (f.years.length) out.push({ label: "Any experience", patch: { years: [] } });
  if (f.region.length) out.push({ label: "All regions", patch: { region: [] } });
  if (f.category.length) out.push({ label: "All categories", patch: { category: [] } });
  if (f.founding) out.push({ label: "Remove Founding", patch: { founding: false } });
  if (f.salary) out.push({ label: "Remove Has pay", patch: { salary: false } });
  if (f.q) out.push({ label: `Clear search “${f.q.slice(0, 24)}”`, patch: { q: "" } });
  return out;
}
