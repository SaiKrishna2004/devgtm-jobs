import { unstable_cache } from "next/cache";
import { collapseNearDuplicates } from "@/lib/near-duplicates";
import { createClient as createAnon } from "@supabase/supabase-js";
import { POSTED_LABELS, parsePosted, parseSort, sortByCompany, sortBySalary, withinPosted, type Posted, type Sort } from "@/lib/feed-sort";
import { hasSalary, splitLocations, FAMILY_LABELS, REGION_LABELS, WORKPLACE_LABELS } from "@/lib/format";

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
  "id, title, role_family, location, workplace, region, is_founding, years_min, visa_sponsorship, salary_min, salary_max, salary_currency, salary_period, salary_basis, first_seen_at, posted_at, last_verified_at, dedupe_key, company_id";

/**
 * Near-duplicates (same company + title + city, different workplace) collapse to one card, the newest (lib/near-duplicates.ts).
 * ON since the owner approved it (7 Dec 2026; it removed 7 cards that day). `npm run audit:data` lists the groups.
 */
const COLLAPSE_NEAR_DUPLICATES = true;

/** One cached read of every live job (~1.4k rows, no descriptions). Everything else is computed from it. */
export const getLiveJobs = unstable_cache(
  async (): Promise<JobRow[]> => {
    const sb = anon();
    const out: JobRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb
        .from("jobs")
        .select(`${JOB_COLS}, company:companies!inner(${COMPANY_COLS})`)
        .eq("status", "live")
        .eq("company.opted_out", false)
        .order("id")
        .range(from, from + 999);
      if (error) throw new Error("jobs read failed");
      for (const r of (data ?? []) as unknown as (JobRow & { company: Company & { opted_out?: boolean } })[]) {
        const { opted_out, ...company } = r.company as Company & { opted_out?: boolean };
        void opted_out;
        out.push({ ...r, company });
      }
      if (!data || data.length < 1000) break;
    }
    return COLLAPSE_NEAR_DUPLICATES ? collapseNearDuplicates(out) : out;
  },
  ["live-jobs-v3"],
  { revalidate: 3600, tags: ["jobs"] },
);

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
  company: string;
  posted: Posted;
  sort: Sort;
  page: number;
};

type Facet = "family" | "region" | "workplace" | "category" | "company" | "posted";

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
    company: one(sp.company).slice(0, 60),
    posted: parsePosted(one(sp.posted)),
    sort: parseSort(one(sp.sort)),
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 500) : 1,
  };
}

function matches(j: JobRow, f: Filters, now: number, skip?: Facet | "founding" | "salary"): boolean {
  if (skip !== "family" && f.family.length && !f.family.includes(j.role_family)) return false;
  if (skip !== "region" && f.region.length && !(j.region && f.region.includes(j.region))) return false;
  if (skip !== "workplace" && f.workplace.length && !f.workplace.includes(j.workplace)) return false;
  if (skip !== "category" && f.category.length && !(j.company.category && f.category.includes(j.company.category))) return false;
  if (skip !== "company" && f.company && j.company.slug !== f.company) return false;
  if (skip !== "posted" && !withinPosted(j, f.posted, now)) return false;
  if (skip !== "founding" && f.founding && !j.is_founding) return false;
  if (skip !== "salary" && f.salary && !hasSalary(j)) return false;
  if (f.q) {
    const hay = `${j.title} ${j.company.name} ${j.location ?? ""} ${j.company.category ?? ""}`.toLowerCase();
    for (const t of f.q.toLowerCase().split(/\s+/)) if (t && !hay.includes(t)) return false;
  }
  return true;
}

function uniqLocations(raws: (string | null)[]): string[] {
  const out: string[] = [];
  for (const r of raws) for (const l of splitLocations(r)) if (!out.some((o) => o.toLowerCase() === l.toLowerCase())) out.push(l);
  return out;
}

/** One card per dedupe_key; the same role in many cities lists all its locations. */
function toCards(rows: JobRow[]): Card[] {
  const by = new Map<string, JobRow[]>();
  for (const r of rows) {
    const g = by.get(r.dedupe_key);
    if (g) g.push(r);
    else by.set(r.dedupe_key, [r]);
  }
  const cards: Card[] = [];
  for (const g of by.values()) {
    g.sort((a, b) => (b.posted_at ?? "").localeCompare(a.posted_at ?? "") || a.id.localeCompare(b.id));
    const rep = g[0];
    const locations = uniqLocations(g.map((x) => x.location));
    cards.push({ ...rep, locations });
  }
  return cards;
}

/** The date we show and sort by: the ATS publish date, falling back to first_seen_at only when it is missing. */
export const shownDate = (c: { posted_at: string | null; first_seen_at: string }) => c.posted_at ?? c.first_seen_at;

/** posted_at desc (fallback first_seen_at); roles posted the same day are interleaved round-robin across companies. */
function sortCards(cards: Card[]): Card[] {
  const bucket = (c: Card) => shownDate(c).slice(0, 10);
  const groups = new Map<string, Card[]>();
  for (const c of cards) {
    const k = bucket(c);
    const g = groups.get(k);
    if (g) g.push(c);
    else groups.set(k, [c]);
  }
  const out: Card[] = [];
  for (const k of [...groups.keys()].sort().reverse()) {
    const perCompany = new Map<string, Card[]>();
    for (const c of groups.get(k)!.sort((a, b) => shownDate(b).localeCompare(shownDate(a)))) {
      const l = perCompany.get(c.company_id);
      if (l) l.push(c);
      else perCompany.set(c.company_id, [c]);
    }
    const lists = [...perCompany.values()].sort((a, b) => b.length - a.length || a[0].company.name.localeCompare(b[0].company.name));
    for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  }
  return out;
}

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
  facets: { family: Option[]; region: Option[]; workplace: Option[]; category: Option[]; posted: Option[]; founding: number; salary: number };
  companyName: string | null;
};

function countBy(rows: JobRow[], key: (j: JobRow) => string | null | undefined): Map<string, number> {
  // count cards (dedupe_key), not rows
  const seen = new Set<string>();
  const m = new Map<string, number>();
  for (const r of rows) {
    const v = key(r);
    if (!v) continue;
    const k = `${v}|${r.dedupe_key}`;
    if (seen.has(k)) continue;
    seen.add(k);
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  return m;
}

export async function getFeed(f: Filters): Promise<Feed> {
  const all = await getLiveJobs();
  const now = Date.now();

  // Facet counts: each facet is counted with every OTHER filter applied, all in this one pass.
  const opts = (facet: Facet, key: (j: JobRow) => string | null | undefined, labels: (v: string) => string, order?: string[]): Option[] => {
    const m = countBy(all.filter((j) => matches(j, f, now, facet)), key);
    const list = [...m.entries()].map(([value, count]) => ({ value, label: labels(value), count }));
    if (order) list.sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value));
    else list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    return list;
  };
  const facets = {
    family: opts("family", (j) => j.role_family, (v) => FAMILY_LABELS[v] ?? v, Object.keys(FAMILY_LABELS)),
    region: opts("region", (j) => j.region, (v) => REGION_LABELS[v] ?? v, Object.keys(REGION_LABELS)),
    workplace: opts("workplace", (j) => (j.workplace === "unknown" ? null : j.workplace), (v) => WORKPLACE_LABELS[v] ?? v, Object.keys(WORKPLACE_LABELS)),
    category: opts("category", (j) => j.company.category, (v) => v),
    posted: (["24h", "7d", "30d"] as const).map((w) => ({
      value: w,
      label: POSTED_LABELS[w],
      count: toCards(all.filter((j) => matches(j, f, now, "posted") && withinPosted(j, w, now))).length,
    })),
    founding: toCards(all.filter((j) => matches(j, f, now, "founding") && j.is_founding)).length,
    salary: toCards(all.filter((j) => matches(j, f, now, "salary") && hasSalary(j))).length,
  };

  const matched = toCards(all.filter((j) => matches(j, f, now)));
  const cards = f.sort === "salary" ? sortBySalary(matched) : f.sort === "company" ? sortByCompany(matched) : sortCards(matched);
  // The "max 2 cards per company" rule exists so one company cannot own a NEWEST feed. For Highest salary and
  // Company A-Z the user asked for that exact ordering, and collapsing would hide the top-paid roles (or break A-Z
  // runs into "+N more" rows), so the cap applies to Newest only.
  const noCap = !!f.company || !!f.q || f.sort !== "newest";

  const pages: FeedItem[][] = [[]];
  if (noCap) {
    cards.forEach((card, i) => {
      if (i > 0 && i % PAGE_SIZE === 0) pages.push([]);
      pages[pages.length - 1].push({ kind: "job", card });
    });
  } else {
    let shown = 0;
    let per = new Map<string, number>();
    let more = new Map<string, { kind: "more"; company: Company; count: number }>();
    for (const card of cards) {
      const n = per.get(card.company_id) ?? 0;
      if (n >= PER_COMPANY_CAP) {
        const m = more.get(card.company_id);
        if (m) m.count++;
        else {
          // The "+N more" row sits right after that company's last shown card on this page.
          const cur = pages[pages.length - 1];
          let at = cur.length;
          while (at > 0 && !(cur[at - 1].kind === "job" && (cur[at - 1] as { card: Card }).card.company_id === card.company_id)) at--;
          const row = { kind: "more" as const, company: card.company, count: 1 };
          cur.splice(at, 0, row);
          more.set(card.company_id, row);
        }
        continue;
      }
      per.set(card.company_id, n + 1);
      pages[pages.length - 1].push({ kind: "job", card });
      if (++shown === PAGE_SIZE) {
        pages.push([]);
        shown = 0;
        per = new Map();
        more = new Map();
      }
    }
    if (pages.length > 1 && pages[pages.length - 1].length === 0) pages.pop();
  }

  const page = Math.min(f.page, pages.length);
  const companyName = f.company ? (all.find((j) => j.company.slug === f.company)?.company.name ?? null) : null;
  return { items: pages[page - 1], page, pages: pages.length, total: cards.length, facets, companyName };
}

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
      const { data, error } = await anon()
        .from("jobs")
        .select(`${JOB_COLS}, description_html, apply_url, source, company:companies!inner(${COMPANY_COLS})`)
        .eq("id", id)
        .eq("status", "live")
        .eq("company.opted_out", false)
        .maybeSingle();
      if (error) throw new Error("job read failed");
      return data as unknown as (JobDetail & { company: Company & { opted_out?: boolean } }) | null;
    },
    ["job-detail-v1", id],
    { revalidate: 3600, tags: ["jobs"] },
  )();
  if (!row) return null;
  const { opted_out, ...company } = row.company as Company & { opted_out?: boolean };
  void opted_out;
  const all = await getLiveJobs();
  const locations = uniqLocations(all.filter((j) => j.dedupe_key === row.dedupe_key).map((j) => j.location));
  return { ...row, company, locations };
}

export type ClosedStub = { id: string; title: string; role_family: string; company_id: string; company_name: string; company_slug: string };

export async function getClosedStub(id: string): Promise<ClosedStub | null> {
  const { data, error } = await anon().rpc("closed_job_stub", { p_id: id });
  if (error || !data || (data as unknown[]).length === 0) return null;
  return (data as ClosedStub[])[0];
}

/** Up to 3 live roles from the same company, topped up from the same role family. */
export async function getRelated(companyId: string, family: string, excludeKey?: string): Promise<Card[]> {
  const all = (await getLiveJobs()).filter((j) => j.dedupe_key !== excludeKey);
  const same = sortCards(toCards(all.filter((j) => j.company_id === companyId && j.role_family === family)));
  const sameCo = sortCards(toCards(all.filter((j) => j.company_id === companyId)));
  const fam = sortCards(toCards(all.filter((j) => j.role_family === family)));
  const out: Card[] = [];
  for (const c of [...same, ...sameCo, ...fam]) {
    if (!out.some((o) => o.dedupe_key === c.dedupe_key)) out.push(c);
    if (out.length === 3) break;
  }
  return out;
}
