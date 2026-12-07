import { fetchJson } from "./http";
import type { RawJob } from "./types";
import type { Salary } from "../facts";
import { vetPay } from "../pay";

type LeverList = { text?: string; content?: string };
export type LeverJob = {
  id: string; text: string; categories?: { location?: string }; workplaceType?: string; createdAt?: number;
  description?: string; lists?: LeverList[]; additional?: string; hostedUrl?: string; applyUrl?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
  salaryDescription?: string; salaryDescriptionPlain?: string;
};

export function leverSalary(r: LeverJob["salaryRange"], label?: string): Salary | null {
  if (!r?.min || !r?.max || !r.currency) return null;
  const iv = (r.interval ?? "").toLowerCase();
  const period = iv.includes("hour") ? "hour" : iv.includes("month") ? "month" : "year";
  return vetPay({ min: Math.round(r.min), max: Math.round(r.max), currency: r.currency, period }, { label });
}

export async function fetchLever(slug: string): Promise<RawJob[]> {
  const data = await fetchJson(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  if (!Array.isArray(data)) throw new Error("unexpected Lever response");
  return mapLever(data as LeverJob[]);
}

/** Pure mapper, unit-tested against a real Sysdig posting (lib/ats/fixtures/lever-sysdig.json). */
export function mapLever(posts: LeverJob[]): RawJob[] {
  return posts.map((j) => ({
    external_id: j.id,
    title: j.text,
    location: j.categories?.location ?? null,
    workplace_hint: j.workplaceType ?? null,
    posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null,
    description_html:
      (j.description ?? "") +
      (j.lists ?? []).map((l) => `<h3>${l.text ?? ""}</h3><ul>${l.content ?? ""}</ul>`).join("") +
      (j.additional ?? ""),
    apply_url: j.applyUrl ?? j.hostedUrl ?? null,
    salary: leverSalary(j.salaryRange, j.salaryDescriptionPlain ?? j.salaryDescription),
  }));
}
