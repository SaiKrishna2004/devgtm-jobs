import { fetchJson } from "./http";
import type { RawJob } from "./types";
import type { Salary } from "../facts";
import { vetPay } from "../pay";

type GhJob = {
  id: number; title: string; location?: { name?: string }; first_published?: string; updated_at?: string;
  content?: string; absolute_url?: string;
  offices?: { name?: string; location?: string | null; child_ids?: number[] }[];
  metadata?: { name?: string; value?: unknown }[] | null;
};

const GENERIC_LOCATION = /^(distributed|remote|hybrid|anywhere|n\/a|-)?[;,\s]*(hybrid|remote)?$/i;

/**
 * Greenhouse's `location.name` is often a bare "Distributed" (Cloudflare: 73 of 539 postings). The real places are in the
 * "Job Posting Location" metadata field, else in the offices. Never returns an empty string: null means "not listed".
 * `hint` keeps the generic word ("Distributed; Hybrid") so the workplace can still be read from it.
 */
export function ghLocation(j: Pick<GhJob, "location" | "offices" | "metadata">): { location: string | null; hint: string | null } {
  const name = (j.location?.name ?? "").trim();
  if (name && !GENERIC_LOCATION.test(name)) return { location: name, hint: null };
  const meta = j.metadata?.find((m) => /job posting location/i.test(m.name ?? ""))?.value;
  const fromMeta = (Array.isArray(meta) ? meta : typeof meta === "string" ? [meta] : []).map((x) => String(x).trim()).filter(Boolean);
  // A parent office such as "AMER" (it has child offices) is a region, not a place: use its country only if nothing else exists.
  const places = (j.offices ?? []).filter((o) => !(o.child_ids?.length)).map((o) => (o.name ?? "").trim()).filter(Boolean);
  const regions = (j.offices ?? []).filter((o) => o.child_ids?.length).map((o) => (o.location ?? o.name ?? "").trim()).filter(Boolean);
  const found = [...new Set(fromMeta.length ? fromMeta : places.length ? places : regions)];
  return { location: found.length ? found.slice(0, 6).join("; ") : null, hint: name || null };
}

/** Greenhouse returns the description HTML-escaped once: unescape, then it goes through sanitize. */
export function unescapeHtml(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

export async function fetchGreenhouse(slug: string): Promise<RawJob[]> {
  const data = (await fetchJson(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
  )) as { jobs?: GhJob[] };
  if (!Array.isArray(data.jobs)) throw new Error("unexpected Greenhouse response");
  return data.jobs.map((j) => {
    const loc = ghLocation(j);
    return {
    external_id: String(j.id),
    title: j.title,
    location: loc.location,
    workplace_hint: loc.hint,
    posted_at: j.first_published ?? j.updated_at ?? null,
    description_html: unescapeHtml(j.content ?? ""),
    apply_url: j.absolute_url ?? null,
    salary: null,
  };
  });
}

export type PayRange = { min_cents?: number; max_cents?: number; currency_type?: string; title?: string; blurb?: string };

/** Called only for GTM matches. Returns null when the company publishes no range. */
export async function fetchGreenhousePay(slug: string, id: string): Promise<Salary | null> {
  const data = (await fetchJson(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(id)}?pay_transparency=true`,
  )) as { pay_input_ranges?: PayRange[] };
  return payFromRanges(data.pay_input_ranges);
}

/**
 * Verified against live GitLab and Datadog responses: { min_cents, max_cents, currency_type, title, blurb }.
 * Several ranges are usually one per location tier. If they disagree on currency we cannot tell which one this job
 * gets: no salary. Same currency: the full span (lowest min to highest max), which the 3x rule in vetPay then checks.
 */
export function payFromRanges(ranges: PayRange[] | undefined): Salary | null {
  const rs = (ranges ?? []).filter((x) => x.min_cents && x.max_cents && x.currency_type);
  if (!rs.length) return null;
  if (new Set(rs.map((r) => r.currency_type)).size > 1) return null;
  const label = rs.map((r) => `${r.title ?? ""} ${(r.blurb ?? "").replace(/<[^>]+>/g, " ")}`).join(" ");
  const period = /\bhourly\b|per hour/i.test(label) ? "hour" : /\bmonthly\b|per month/i.test(label) ? "month" : "year";
  const div = period === "year" ? 100 : 100;
  return vetPay(
    { min: Math.round(Math.min(...rs.map((r) => r.min_cents!)) / div), max: Math.round(Math.max(...rs.map((r) => r.max_cents!)) / div), currency: rs[0].currency_type!, period },
    { label },
  );
}
