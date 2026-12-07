import { fetchJson } from "./http";
import type { RawJob } from "./types";
import { classifyTitle } from "../classify";

/**
 * SmartRecruiters Posting API (documented, public, no key): GET /v1/companies/{id}/postings (a page of listings, no description) and
 * GET /v1/companies/{id}/postings/{postingId} (one posting with its job ad). An unknown company id answers 200 with an empty list, so an
 * empty board is not proof of a typo; the identity check in verify-sources is what admits a company.
 */
export type SrListItem = {
  id: string; name: string; releasedDate?: string;
  location?: { city?: string; region?: string; country?: string; remote?: boolean; hybrid?: boolean; fullLocation?: string };
};
export type SrDetail = SrListItem & {
  postingUrl?: string; applyUrl?: string; active?: boolean;
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> };
};

const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/;
const PAGE = 100;
const SECTIONS = ["companyDescription", "jobDescription", "qualifications", "additionalInformation"] as const;

export async function fetchSmartRecruiters(slug: string): Promise<RawJob[]> {
  if (!SLUG.test(slug)) throw new Error("invalid SmartRecruiters company id");
  const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings`;
  const items: SrListItem[] = [];
  for (let offset = 0; offset < 5000; offset += PAGE) {
    const page = (await fetchJson(`${base}?limit=${PAGE}&offset=${offset}`)) as { content?: SrListItem[]; totalFound?: number };
    if (!Array.isArray(page.content)) throw new Error("unexpected SmartRecruiters response");
    items.push(...page.content);
    if (page.content.length < PAGE || items.length >= (page.totalFound ?? 0)) break;
  }
  // The job ad is a second request per posting, so fetch it only for postings whose title could be a GTM role. Everything else is
  // returned with no description and is dropped by the title classifier in ingest exactly as before.
  const out: RawJob[] = [];
  for (const it of items) {
    let detail: SrDetail | null = null;
    if (classifyTitle(it.name)) {
      try { detail = (await fetchJson(`${base}/${encodeURIComponent(it.id)}`)) as SrDetail; } catch { detail = null; }
    }
    out.push(mapSmartRecruiters(detail ?? it)[0]);
  }
  return out;
}

const html = (d: SrDetail) => SECTIONS.map((k) => d.jobAd?.sections?.[k]).filter((s) => s?.text).map((s) => `<h3>${s!.title ?? ""}</h3>${s!.text}`).join("");

/** Pure mapper (one item, or one detail), tested against real Optimizely responses in lib/ats/fixtures. */
export function mapSmartRecruiters(d: SrDetail): RawJob[] {
  const l = d.location;
  return [{
    external_id: d.id,
    title: d.name,
    location: l?.fullLocation ?? ([l?.city, l?.region, l?.country?.toUpperCase()].filter(Boolean).join(", ") || null),
    workplace_hint: l?.remote ? "Remote" : l?.hybrid ? "Hybrid" : null,
    posted_at: d.releasedDate ?? null,
    description_html: html(d),
    apply_url: d.postingUrl ?? d.applyUrl ?? null,
    salary: null,
  }];
}
