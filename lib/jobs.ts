import { unstable_cache } from "next/cache";
import { ANYWHERE, COUNTRY_LABEL, KNOWN_COUNTRIES } from "@/lib/countries";
import { LEVEL_LABELS, LEVELS, parseBasis, parseMinPay, YEARS, YEARS_LABELS, type Basis } from "@/lib/feed-filters";
import { createClient as createAnon } from "@supabase/supabase-js";
import { parsePosted, parseSort, type Posted, type Sort } from "@/lib/feed-sort";
import { splitLocations, FAMILY_LABELS, REGION_LABELS, WORKPLACE_LABELS } from "@/lib/format";

/** Anon-key, cookie-free client: reads are public and cacheable (data changes once a day). */
function anon() {
  return createAnon(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type Company = {
  id: string;
  slug: string;
  name: string;
  domain: string;
  website: string | null;
  logo_url: string | null;
  one_liner: string | null;
  category: string | null;
  github_org: string | null;
  docs_url: string | null;
  github_stars: number | null;
  /** Computed from the live list (not stored): distinct live roles, and those first listed in the last 30 days. */
  open_roles?: number;
  added_30d?: number;
};

export type JobRow = {
  id: string;
  title: string;
  role_family: string;
  location: string | null;
  workplace: string;
  region: string | null;
  is_founding: boolean;
  years_min: number | null;
  seniority: string | null;
  countries: string[];
  /** Top of the pay range in USD a year (converted at the latest daily rate), null when no pay. */
  pay_usd: number | null;
  /** true when the stored currency is not USD, so the figure is approximate. */
  pay_converted: boolean;
  visa_sponsorship: boolean | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  salary_basis: string | null;
  first_seen_at: string;
  posted_at: string | null;
  last_verified_at: string;
  dedupe_key: string;
  company_id: string;
  company: Company;
};

export type Card = JobRow & { locations: string[] };

const COMPANY_COLS =
  "id, slug, name, domain, website, logo_url, one_liner, category, github_org, docs_url, github_stars, opted_out";
const JOB_COLS =
  "id, title, role_family, location, workplace, region, is_founding, years_min, seniority, countries, visa_sponsorship, salary_min, salary_max, salary_currency, salary_period, salary_basis, first_seen_at, posted_at, last_verified_at, dedupe_key, company_id";

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------
export type Filters = {
  q: string;
  family: string[];
  region: string[];
  workplace: string[];
  founding: boolean;
  salary: boolean;
  category: string[];
  country: string[];
  level: string[];
  years: string[];
  /** Minimum pay in thousands of USD a year (0 = off), and which pay basis counts. */
  minpay: number;
  basis: Basis;
  /** "Show them": keep jobs with no pay in the list while a pay filter is on. */
  nopay: boolean;
  company: string;
  posted: Posted;
  sort: Sort;
  page: number;
};


const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
/** "?family=sales,devrel" -> ["sales","devrel"] (a repeated param works too). Capped so a URL cannot blow up the work done. */
const many = (v: string | string[] | undefined): string[] => {
  const raw = Array.isArray(v) ? v.join(",") : (v ?? "");
  return [...new Set(raw.split(",").map((x) => x.trim().slice(0, 60)).filter(Boolean))].slice(0, 12);
};

export function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const page = parseInt(one(sp.page), 10);
  return {
    q: one(sp.q).trim().slice(0, 100),
    family: many(sp.family),
    region: many(sp.region),
    workplace: many(sp.workplace),
    founding: one(sp.founding) === "1",
    salary: one(sp.salary) === "1",
    category: many(sp.category),
    country: many(sp.country).filter((c) => KNOWN_COUNTRIES.has(c)),
    level: many(sp.level).filter((v) => (LEVELS as readonly string[]).includes(v)),
    years: many(sp.years).filter((v) => (YEARS as readonly string[]).includes(v)),
    minpay: parseMinPay(one(sp.minpay)),
    basis: parseBasis(one(sp.basis)),
    nopay: one(sp.nopay) === "1",
    company: one(sp.company).slice(0, 60),
    posted: parsePosted(one(sp.posted)),
    sort: parseSort(one(sp.sort)),
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 500) : 1,
  };
}

export function uniqLocations(raws: (string | null)[]): string[] {
  const out: string[] = [];
  for (const r of raws) for (const l of splitLocations(r)) if (!out.some((o) => o.toLowerCase() === l.toLowerCase())) out.push(l);
  return out;
}

/** The date we show and sort by: the ATS publish date, falling back to first_seen_at only when it is missing. */
export const shownDate = (c: { posted_at: string | null; first_seen_at: string }) => c.posted_at ?? c.first_seen_at;

export const PAGE_SIZE = 20;
export const PER_COMPANY_CAP = 2;

export type FeedItem =
  | { kind: "job"; card: Card }
  | { kind: "more"; company: Company; count: number };

export type Option = { value: string; label: string; count: number };

export type Feed = {
  items: FeedItem[];
  page: number;
  pages: number;
  total: number;
  facets: { family: Option[]; region: Option[]; workplace: Option[]; category: Option[]; country: Option[]; level: Option[]; years: Option[]; founding: number; salary: number };
  /** While a pay filter is on: matching roles that list no pay (hidden), for the "+N roles don't list pay" link. */
  noPay: number;
  companyName: string | null;
};

/** The filters as the jsonb the SQL feed functions read (migration 0021). Only what is set is sent. */
export function toRpcFilters(f: Filters, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const p: Record<string, unknown> = { page: f.page, page_size: PAGE_SIZE, cap: PER_COMPANY_CAP, sort: f.sort, ...extra };
  for (const k of ["family", "region", "workplace", "category", "country", "level", "years"] as const) if (f[k].length) p[k] = f[k];
  if (f.q) p.q = f.q;
  if (f.founding) p.founding = true;
  if (f.salary) p.salary = true;
  if (f.minpay > 0) p.minpay = f.minpay;
  if (f.basis) p.basis = f.basis;
  if (f.nopay) p.nopay = true;
  if (f.company) p.company = f.company;
  if (f.posted) p.posted = f.posted;
  return p;
}

type Counts = Record<string, number>;
const toOptions = (counts: Counts | undefined, labels: (v: string) => string, order?: string[]): Option[] => {
  const list = Object.entries(counts ?? {}).map(([value, count]) => ({ value, label: labels(value), count }));
  if (order) list.sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value));
  else list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return list;
};

type RpcCard = Omit<Card, "locations"> & { locations_raw: (string | null)[] };
type RpcFeed = { items: ({ kind: "job"; card: RpcCard } | { kind: "more"; company: Company; count: number })[]; page: number; pages: number; total: number; noPay: number; companyName: string | null; facets: Record<string, Counts | number> };

const toCard = ({ locations_raw, ...rest }: RpcCard): Card => ({ ...rest, locations: uniqLocations(locations_raw ?? []) });

/** Map the SQL feed result to the Feed the pages render. Pure, so scripts/feed-equivalence.ts can use it on the same JSON. */
export function feedFromRpc(r: RpcFeed): Feed {
  const fc = r.facets;
  const c = (k: string) => fc[k] as Counts;
  return {
    items: r.items.map((it): FeedItem => (it.kind === "job" ? { kind: "job", card: toCard(it.card) } : { kind: "more", company: it.company, count: it.count })),
    page: r.page, pages: r.pages, total: r.total, noPay: r.noPay, companyName: r.companyName,
    facets: {
      family: toOptions(c("family"), (v) => FAMILY_LABELS[v] ?? v, Object.keys(FAMILY_LABELS)),
      region: toOptions(c("region"), (v) => REGION_LABELS[v] ?? v, Object.keys(REGION_LABELS)),
      workplace: toOptions(c("workplace"), (v) => WORKPLACE_LABELS[v] ?? v, Object.keys(WORKPLACE_LABELS)),
      category: toOptions(c("category"), (v) => v),
      country: toOptions(c("country"), COUNTRY_LABEL).sort((a, b) => (a.value === ANYWHERE ? -1 : b.value === ANYWHERE ? 1 : b.count - a.count || a.label.localeCompare(b.label))),
      level: toOptions(c("level"), (v) => LEVEL_LABELS[v as keyof typeof LEVEL_LABELS] ?? v, [...LEVELS]),
      years: toOptions(c("years"), (v) => YEARS_LABELS[v as keyof typeof YEARS_LABELS] ?? v, [...YEARS]),
      founding: fc.founding as number,
      salary: fc.salary as number,
    },
  };
}

/** One page of the feed, computed in Postgres. Per-query results are small, so they are cached for an hour (the ingest clears the "jobs" tag). */
export async function getFeed(f: Filters): Promise<Feed> {
  const p = toRpcFilters(f);
  const run = unstable_cache(
    async () => {
      const { data, error } = await anon().rpc("feed", { p });
      if (error) throw new Error("feed read failed");
      return data as unknown as RpcFeed;
    },
    ["feed-v1", JSON.stringify(p)],
    { revalidate: 3600, tags: ["jobs"] },
  );
  return feedFromRpc(await run());
}

/** How many roles matching these filters were posted after `sinceIso` (the date shown on cards: posted_at, else first_seen_at). */
export async function countNewSince(f: Filters, sinceIso: string): Promise<number> {
  const { data, error } = await anon().rpc("feed_new_since", { p: toRpcFilters(f, { since: new Date(sinceIso).toISOString() }) });
  if (error) throw new Error("count failed");
  return Number(data ?? 0);
}

/**
 * The number the hero, the About page and the unfiltered list all show: it IS the unfiltered feed's total (the same cached query as the
 * home page), so the three can never disagree, not even for the minutes between two cache refreshes.
 */
export async function getHeadlineRoles(): Promise<number> {
  return (await getFeed(parseFilters({}))).total;
}

/** Headline numbers: distinct roles and companies with a live role. */
export const getStats = unstable_cache(
  async (): Promise<{ roles: number; companies: number }> => {
    const { data, error } = await anon().rpc("feed_stats");
    if (error) throw new Error("stats read failed");
    const d = data as { roles?: number; companies?: number } | null;
    return { roles: d?.roles ?? 0, companies: d?.companies ?? 0 };
  },
  ["feed-stats-v1"],
  { revalidate: 3600, tags: ["jobs"] },
);

// ---------------------------------------------------------------------------
// Job detail
// ---------------------------------------------------------------------------
export type JobDetail = JobRow & {
  description_html: string | null;
  apply_url: string | null;
  source: string;
  locations: string[];
};

export async function getJobDetail(id: string): Promise<JobDetail | null> {
  const row = await unstable_cache(
    async () => {
      const sb = anon();
      const { data, error } = await sb
        .from("jobs")
        .select(`${JOB_COLS}, description_html, apply_url, source, company:companies!inner(${COMPANY_COLS})`)
        .eq("id", id)
        .eq("status", "live")
        .eq("company.opted_out", false)
        .maybeSingle();
      if (error) throw new Error("job read failed");
      if (!data) return null;
      // The derived parts come from the live_jobs view and feed_card (migration 0021): the card key, USD pay, company signals, and every
      // location of this role (the same role in several cities is one card).
      const [{ data: card }, { data: peers }] = await Promise.all([
        sb.rpc("feed_card", { rep: id, locs: [] }),
        sb.from("live_jobs").select("location, card_key").eq("id", id).maybeSingle().then(async (k) =>
          k.data ? sb.from("live_jobs").select("location, posted_at").eq("card_key", k.data.card_key).order("posted_at", { ascending: false, nullsFirst: false }).order("id") : { data: [] as { location: string | null }[] }),
      ]);
      return { row: data as unknown as JobDetail & { company: Company & { opted_out?: boolean } }, card: card as unknown as RpcCard | null, locations: (peers ?? []).map((x) => x.location) };
    },
    ["job-detail-v2", id],
    { revalidate: 3600, tags: ["jobs"] },
  )();
  if (!row) return null;
  const { opted_out, ...company } = row.row.company as Company & { opted_out?: boolean };
  void opted_out;
  const live = row.card;
  return {
    ...row.row,
    dedupe_key: live?.dedupe_key ?? row.row.dedupe_key,
    pay_usd: live?.pay_usd ?? null,
    pay_converted: live?.pay_converted ?? false,
    countries: live?.countries ?? [],
    seniority: live?.seniority ?? null,
    company: { ...company, open_roles: live?.company.open_roles, added_30d: live?.company.added_30d },
    locations: uniqLocations(row.locations),
  };
}

export type ClosedStub = { id: string; title: string; role_family: string; company_id: string; company_name: string; company_slug: string };

export async function getClosedStub(id: string): Promise<ClosedStub | null> {
  const { data, error } = await anon().rpc("closed_job_stub", { p_id: id });
  if (error || !data || (data as unknown[]).length === 0) return null;
  return (data as ClosedStub[])[0];
}

/** Up to 3 live roles from the same company, topped up from the same role family (newest first, as the feed orders them). */
export async function getRelated(companyId: string, family: string, excludeKey?: string): Promise<Card[]> {
  const sb = anon();
  const base = excludeKey ? { exclude_key: excludeKey } : {};
  const top = async (p: Record<string, unknown>) => {
    const { data, error } = await sb.rpc("feed_top", { p: { ...base, ...p }, lim: 6 });
    if (error) throw new Error("related read failed");
    return ((data ?? []) as RpcCard[]).map(toCard);
  };
  const [same, sameCo, fam] = await Promise.all([
    top({ company_id: companyId, family: [family] }),
    top({ company_id: companyId }),
    top({ family: [family] }),
  ]);
  const out: Card[] = [];
  for (const c of [...same, ...sameCo, ...fam]) {
    if (!out.some((o) => o.dedupe_key === c.dedupe_key)) out.push(c);
    if (out.length === 3) break;
  }
  return out;
}


/** One company by slug for its page (null when unknown or opted out). Works for a company with no live role too. */
export const getCompany = unstable_cache(
  async (slug: string): Promise<Company | null> => {
    const { data, error } = await anon().from("companies").select(COMPANY_COLS).eq("slug", slug).eq("opted_out", false).maybeSingle();
    if (error) throw new Error("company read failed");
    if (!data) return null;
    const { opted_out, ...c } = data as unknown as Company & { opted_out?: boolean };
    void opted_out;
    return c;
  },
  ["company-v1"],
  { revalidate: 3600, tags: ["jobs"] },
);

/** Every company with a live role, for the sitemap. */
export async function getCompanySlugs(): Promise<string[]> {
  const { data, error } = await anon().from("live_jobs").select("company_slug").limit(5000);
  if (error) throw new Error("slugs read failed");
  return [...new Set((data ?? []).map((r) => (r as { company_slug: string }).company_slug))];
}

/** "More roles at <company>" (up to 4) and "Similar roles" (same family, same country if the role has one; up to 4). Neither repeats the current role or the other list. */
export async function getMoreAndSimilar(job: { id: string; company_id: string; role_family: string; dedupe_key: string; countries: string[] }): Promise<{ more: Card[]; similar: Card[] }> {
  const sb = anon();
  const top = async (p: Record<string, unknown>, lim: number) => {
    const { data, error } = await sb.rpc("feed_top", { p: { exclude_key: job.dedupe_key, ...p }, lim });
    if (error) throw new Error("related read failed");
    return ((data ?? []) as RpcCard[]).map(toCard);
  };
  const country = job.countries.find((c) => c !== ANYWHERE);
  const [more, similarRaw] = await Promise.all([
    top({ company_id: job.company_id }, 4),
    top({ family: [job.role_family], ...(country ? { country: [country] } : {}) }, 12),
  ]);
  const keys = new Set([job.dedupe_key, ...more.map((m) => m.dedupe_key)]);
  const ids = new Set([job.id, ...more.map((m) => m.id)]);
  const similar: Card[] = [];
  for (const c of similarRaw) {
    if (ids.has(c.id) || keys.has(c.dedupe_key) || c.company_id === job.company_id) continue;
    keys.add(c.dedupe_key); similar.push(c);
    if (similar.length === 4) break;
  }
  return { more: more.filter((m) => m.id !== job.id), similar };
}
