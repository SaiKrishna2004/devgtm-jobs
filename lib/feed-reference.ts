/**
 * THE REFERENCE. This is the feed exactly as it worked before it moved into Postgres (migration 0021): every live job in memory,
 * filtered, grouped into cards, sorted, capped and paged in JavaScript. The app no longer calls it. It stays because it is the
 * executable specification the SQL is proven identical to: scripts/feed-equivalence.ts runs both on the same real rows for 20 real
 * filter URLs and compares card ids, order, totals, pages and every facet count. If the feed's rules change, change this first.
 */
import { collapseNearDuplicates } from "@/lib/near-duplicates";
import { ANYWHERE, COUNTRY_LABEL } from "@/lib/countries";
import { LEVEL_LABELS, LEVELS, levelOf, passesPay, payFilterOn, YEARS, YEARS_LABELS, yearsBucket } from "@/lib/feed-filters";
import { ratesFromRows, toAnnualUsd } from "@/lib/fx";
import { sortByCompany, sortBySalary, withinPosted } from "@/lib/feed-sort";
import { hasSalary, FAMILY_LABELS, REGION_LABELS, WORKPLACE_LABELS } from "@/lib/format";
import { PAGE_SIZE, PER_COMPANY_CAP, shownDate, uniqLocations, type Card, type Company, type Feed, type FeedItem, type Filters, type JobRow, type Option } from "@/lib/jobs";

type Facet = "family" | "region" | "workplace" | "category" | "company" | "posted" | "country" | "level" | "years" | "pay";

/** What getLiveJobs did after reading the rows: pay in USD, near-duplicate collapse, company signals. `raw` rows come with `company` joined. */
export function referenceRows(raw: (JobRow & { company: Company & { opted_out?: boolean } })[], fxRows: { currency: string; usd_per: number | string }[] | null): JobRow[] {
  const rates = ratesFromRows(fxRows);
  const out: JobRow[] = [];
  for (const r of raw) {
    const { opted_out, ...company } = r.company as Company & { opted_out?: boolean };
    void opted_out;
    const usd = toAnnualUsd({ min: r.salary_min, max: r.salary_max, currency: r.salary_currency, period: r.salary_period }, rates);
    out.push({ ...r, company, pay_usd: usd, pay_converted: usd != null && (r.salary_currency ?? "").toUpperCase() !== "USD", countries: r.countries ?? [] });
  }
  const rows = collapseNearDuplicates(out);
  const cutoff = Date.now() - 30 * 24 * 3600e3;
  const open = new Map<string, Set<string>>();
  const fresh = new Map<string, Set<string>>();
  for (const r of rows) {
    (open.get(r.company_id) ?? open.set(r.company_id, new Set()).get(r.company_id)!).add(r.dedupe_key);
    if (new Date(r.posted_at ?? r.first_seen_at).getTime() >= cutoff) (fresh.get(r.company_id) ?? fresh.set(r.company_id, new Set()).get(r.company_id)!).add(r.dedupe_key);
  }
  return rows.map((r) => ({ ...r, company: { ...r.company, open_roles: open.get(r.company_id)?.size ?? 0, added_30d: fresh.get(r.company_id)?.size ?? 0 } }));
}

function matches(j: JobRow, f: Filters, now: number, skip?: Facet | "founding" | "salary"): boolean {
  if (skip !== "family" && f.family.length && !f.family.includes(j.role_family)) return false;
  if (skip !== "region" && f.region.length && !(j.region && f.region.includes(j.region))) return false;
  if (skip !== "workplace" && f.workplace.length && !f.workplace.includes(j.workplace)) return false;
  if (skip !== "category" && f.category.length && !(j.company.category && f.category.includes(j.company.category))) return false;
  if (skip !== "country" && f.country.length && !j.countries.some((c) => f.country.includes(c))) return false;
  if (skip !== "level" && f.level.length && !(levelOf(j.seniority) && f.level.includes(levelOf(j.seniority)!))) return false;
  if (skip !== "years" && f.years.length && !(yearsBucket(j.years_min) && f.years.includes(yearsBucket(j.years_min)!))) return false;
  if (skip !== "pay" && !passesPay(j, f)) return false;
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

function countByMulti(rows: JobRow[], keys: (j: JobRow) => string[]): Map<string, number> {
  const seen = new Set<string>();
  const m = new Map<string, number>();
  for (const r of rows) {
    for (const v of keys(r)) {
      const k = `${v}|${r.dedupe_key}`;
      if (seen.has(k)) continue;
      seen.add(k);
      m.set(v, (m.get(v) ?? 0) + 1);
    }
  }
  return m;
}

export function computeFeed(all: JobRow[], f: Filters, now: number = Date.now()): Feed {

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
    country: (() => {
      const m = countByMulti(all.filter((j) => matches(j, f, now, "country")), (j) => j.countries);
      return [...m.entries()].map(([value, count]) => ({ value, label: COUNTRY_LABEL(value), count })).sort((a, b) => (a.value === ANYWHERE ? -1 : b.value === ANYWHERE ? 1 : b.count - a.count || a.label.localeCompare(b.label)));
    })(),
    level: opts("level", (j) => levelOf(j.seniority), (v) => LEVEL_LABELS[v as keyof typeof LEVEL_LABELS] ?? v, [...LEVELS]),
    years: opts("years", (j) => yearsBucket(j.years_min), (v) => YEARS_LABELS[v as keyof typeof YEARS_LABELS] ?? v, [...YEARS]),
    founding: toCards(all.filter((j) => matches(j, f, now, "founding") && j.is_founding)).length,
    salary: toCards(all.filter((j) => matches(j, f, now, "salary") && hasSalary(j))).length,
  };

  const matched = toCards(all.filter((j) => matches(j, f, now)));
  const noPay = payFilterOn(f) && !f.nopay ? toCards(all.filter((j) => matches(j, { ...f, nopay: true }, now) && j.pay_usd == null)).length : 0;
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
  return { items: pages[page - 1], page, pages: pages.length, total: cards.length, facets, companyName, noPay };
}

