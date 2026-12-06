import { fetchJson } from "./http";
import type { RawJob } from "./types";
import type { Salary } from "../facts";

type AshbyComponent = { compensationType?: string; interval?: string; currencyCode?: string | null; minValue?: number | null; maxValue?: number | null };
type AshbyJob = {
  id: string; title: string; location?: string; isListed?: boolean; isRemote?: boolean; workplaceType?: string;
  publishedAt?: string; descriptionHtml?: string; jobUrl?: string; applyUrl?: string;
  compensation?: { summaryComponents?: AshbyComponent[] };
};

function salary(comps: AshbyComponent[] | undefined): Salary | null {
  const c = comps?.find((x) => x.compensationType === "Salary" && x.minValue && x.maxValue && x.currencyCode);
  if (!c) return null;
  const iv = (c.interval ?? "").toUpperCase();
  const period = iv.includes("HOUR") ? "hour" : iv.includes("MONTH") ? "month" : "year";
  return { min: Math.round(c.minValue!), max: Math.round(c.maxValue!), currency: c.currencyCode!, period };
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
      salary: salary(j.compensation?.summaryComponents),
    }));
}
