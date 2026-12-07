import { fetchJson } from "./http";
import type { RawJob } from "./types";
import type { Salary } from "../facts";
import { judgePay, type PayVerdict } from "../pay";

type AshbyComponent = { summary?: string; compensationType?: string; interval?: string; currencyCode?: string | null; minValue?: number | null; maxValue?: number | null };
type AshbyTier = { tierSummary?: string; components?: AshbyComponent[] };
type AshbyJob = {
  id: string; title: string; location?: string; isListed?: boolean; isRemote?: boolean; workplaceType?: string;
  publishedAt?: string; descriptionHtml?: string; jobUrl?: string; applyUrl?: string;
  compensation?: { compensationTierSummary?: string | null; summaryComponents?: AshbyComponent[]; compensationTiers?: AshbyTier[] };
};

/**
 * Structured pay from Ashby, vetted (lib/pay.ts). The label ("OTE $132K - $178K", "Base Salary $85K - $105K") lives on the
 * tier, not on summaryComponents, so both are read: the label decides whether the figure is OTE, base, or unknown.
 */
export function ashbySalary(comp: AshbyJob["compensation"]): Salary | null {
  return judgeAshby(comp).pay;
}

export function judgeAshby(comp: AshbyJob["compensation"]): PayVerdict {
  const comps = comp?.summaryComponents;
  const c = comps?.find((x) => x.compensationType === "Salary" && x.minValue && x.maxValue && x.currencyCode);
  if (!c) return { pay: null, why: "none" };
  const tiers = comp?.compensationTiers ?? [];
  const label = [comp?.compensationTierSummary, ...tiers.map((t) => t.tierSummary), ...tiers.flatMap((t) => (t.components ?? []).filter((x) => x.compensationType === "Salary").map((x) => x.summary))].filter(Boolean).join(" | ");
  const variablePay = tiers.some((t) => (t.components ?? []).some((x) => x.compensationType === "Commission" || x.compensationType === "Bonus")) || /commission|bonus/i.test(label);
  const iv = (c.interval ?? "").toUpperCase();
  const period = iv.includes("HOUR") ? "hour" : iv.includes("MONTH") ? "month" : "year";
  return judgePay({ min: Math.round(c.minValue!), max: Math.round(c.maxValue!), currency: c.currencyCode!, period }, { label, variablePay });
}

export async function fetchAshby(slug: string): Promise<RawJob[]> {
  const data = (await fetchJson(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
  )) as { jobs?: AshbyJob[] };
  if (!Array.isArray(data.jobs)) throw new Error("unexpected Ashby response");
  return data.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => ({
      external_id: j.id,
      title: j.title,
      location: j.location ?? null,
      workplace_hint: j.workplaceType ?? (j.isRemote ? "Remote" : null),
      posted_at: j.publishedAt ?? null,
      description_html: j.descriptionHtml ?? "",
      apply_url: j.applyUrl ?? j.jobUrl ?? null,
      salary: ashbySalary(j.compensation),
    }));
}
