import { fetchJson } from "./http";
import type { RawJob } from "./types";

/** Recruitee Careers Site API (documented, public): GET https://{company}.recruitee.com/api/offers/ -> { offers: [...] }. */
export type RecruiteeOffer = {
  id: number | string; title: string; status?: string; location?: string | null; city?: string | null; country?: string | null;
  remote?: boolean; hybrid?: boolean; on_site?: boolean; published_at?: string | null; created_at?: string | null;
  description?: string | null; requirements?: string | null; careers_url?: string | null; careers_apply_url?: string | null;
  salary?: { min?: string | number | null; max?: string | number | null; currency?: string | null; period?: string | null } | null;
};

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

export async function fetchRecruitee(slug: string): Promise<RawJob[]> {
  if (!SLUG.test(slug)) throw new Error("invalid Recruitee board name");
  const data = (await fetchJson(`https://${slug}.recruitee.com/api/offers/`)) as { offers?: RecruiteeOffer[] };
  if (!Array.isArray(data.offers)) throw new Error("unexpected Recruitee response");
  return mapRecruitee(data.offers);
}

/** "2026-08-11 10:35:00 UTC" -> ISO. Anything else -> null. */
const utc = (s?: string | null) => {
  const m = s?.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) UTC$/);
  return m ? `${m[1]}T${m[2]}Z` : null;
};

/** Pure mapper, tested against a real Apideck response (lib/ats/fixtures/recruitee-apideck.json). Pay is left to the text fallback in ingest: Recruitee's salary field is free-form per company. */
export function mapRecruitee(offers: RecruiteeOffer[]): RawJob[] {
  return offers
    .filter((o) => (o.status ?? "published") === "published")
    .map((o) => ({
      external_id: String(o.id),
      title: o.title,
      location: [o.city, o.country].filter(Boolean).join(", ") || o.location || null, // Recruitee writes "Remote job" in `location` for remote offers; the city and country are the place
      workplace_hint: o.remote ? (o.hybrid ? "Hybrid" : "Remote") : o.hybrid ? "Hybrid" : o.on_site ? "Onsite" : null,
      posted_at: utc(o.published_at) ?? utc(o.created_at),
      description_html: (o.description ?? "") + (o.requirements ? `<h3>Requirements</h3>${o.requirements}` : ""),
      apply_url: o.careers_apply_url ?? o.careers_url ?? null,
      salary: null,
    }));
}
