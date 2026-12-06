import { fetchJson } from "./http";
import type { RawJob } from "./types";
import type { Salary } from "../facts";

type GhJob = {
  id: number; title: string; location?: { name?: string }; first_published?: string; updated_at?: string;
  content?: string; absolute_url?: string;
};

/** Greenhouse returns the description HTML-escaped once: unescape, then it goes through sanitize. */
export function unescapeHtml(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

export async function fetchGreenhouse(slug: string): Promise<RawJob[]> {
  const data = (await fetchJson(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
  )) as { jobs?: GhJob[] };
  if (!Array.isArray(data.jobs)) throw new Error("unexpected Greenhouse response");
  return data.jobs.map((j) => ({
    external_id: String(j.id),
    title: j.title,
    location: j.location?.name ?? null,
    workplace_hint: null,
    posted_at: j.first_published ?? j.updated_at ?? null,
    description_html: unescapeHtml(j.content ?? ""),
    apply_url: j.absolute_url ?? null,
    salary: null,
  }));
}

export type PayRange = { min_cents?: number; max_cents?: number; currency_type?: string };

/** Called only for GTM matches. Returns null when the company publishes no range. */
export async function fetchGreenhousePay(slug: string, id: string): Promise<Salary | null> {
  const data = (await fetchJson(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(id)}?pay_transparency=true`,
  )) as { pay_input_ranges?: PayRange[] };
  return payFromRanges(data.pay_input_ranges);
}

/** Verified against a live GitLab response (2026-12-06): { min_cents, max_cents, currency_type, title, blurb }. First range wins. */
export function payFromRanges(ranges: PayRange[] | undefined): Salary | null {
  const r = ranges?.find((x) => x.min_cents && x.max_cents && x.currency_type);
  if (!r) return null;
  return { min: Math.round(r.min_cents! / 100), max: Math.round(r.max_cents! / 100), currency: r.currency_type!, period: "year" };
}
