import { fetchJson } from "./http";
import type { RawJob } from "./types";
import type { Salary } from "../facts";

type LeverList = { text?: string; content?: string };
type LeverJob = {
  id: string; text: string; categories?: { location?: string }; workplaceType?: string; createdAt?: number;
  description?: string; lists?: LeverList[]; additional?: string; hostedUrl?: string; applyUrl?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
};

function salary(r: LeverJob["salaryRange"]): Salary | null {
  if (!r?.min || !r?.max || !r.currency) return null;
  const iv = (r.interval ?? "").toLowerCase();
  const period = iv.includes("hour") ? "hour" : iv.includes("month") ? "month" : "year";
  return { min: Math.round(r.min), max: Math.round(r.max), currency: r.currency, period };
}

// NOTE: written from the documented Lever shape; no verified company uses Lever yet, so it has no live sample.
export async function fetchLever(slug: string): Promise<RawJob[]> {
  const data = await fetchJson(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  if (!Array.isArray(data)) throw new Error("unexpected Lever response");
  return (data as LeverJob[]).map((j) => ({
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
    salary: salary(j.salaryRange),
  }));
}
