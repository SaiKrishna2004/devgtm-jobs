import { splitLocations } from "./format";

/** Lower-case, alphanumerics only: the same title written two ways compares equal. */
export const normTitle = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const CITY_ALIAS: Record<string, string> = { nyc: "new york", "new york city": "new york", sf: "san francisco", "san francisco bay area": "san francisco", "sf bay area": "san francisco", "bay area": "san francisco" };

/** "New York City, NY" / "New York, United States" / "NYC" -> "new york". Remote/hybrid words are not part of the city. */
export function cityKey(place: string): string {
  const first = place
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\((remote|hybrid|on-?site)[^)]*\)/g, "")
    .split(",")[0]
    .trim()
    .replace(/\s+(city)$/, " city")
    .replace(/\s+/g, " ");
  return CITY_ALIAS[first] ?? first;
}

export const cityKeys = (location: string | null): string[] => splitLocations(location).map(cityKey).filter(Boolean);

type Row = { id: string; company_id: string; title: string; location: string | null; posted_at: string | null; first_seen_at?: string; dedupe_key: string };
const when = (r: Row) => r.posted_at ?? r.first_seen_at ?? "";

/**
 * Near-duplicates: same company, same normalized title, at least one city in common (workplace ignored), e.g. Teleport's
 * "Enterprise Account Executive - NYC" posted once as Remote and once as Hybrid. Returns groups of 2+ rows,
 * newest first. A role with no city is never merged with anything (we are not sure it is the same job).
 */
export function nearDuplicateGroups<T extends Row>(rows: T[]): T[][] {
  const byTitle = new Map<string, T[]>();
  for (const r of rows) {
    const k = `${r.company_id}:${normTitle(r.title)}`;
    (byTitle.get(k) ?? byTitle.set(k, []).get(k)!).push(r);
  }
  const groups: T[][] = [];
  for (const g of byTitle.values()) {
    if (g.length < 2) continue;
    // union rows that share a city
    const parent = g.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const seen = new Map<string, number>();
    g.forEach((r, i) => {
      for (const c of cityKeys(r.location)) {
        const j = seen.get(c);
        if (j === undefined) seen.set(c, i);
        else parent[find(i)] = find(j);
      }
    });
    const comp = new Map<number, T[]>();
    g.forEach((r, i) => (comp.get(find(i)) ?? comp.set(find(i), []).get(find(i))!).push(r));
    for (const c of comp.values()) {
      // Only rows that really differ in dedupe_key are an issue: identical keys already show as one card.
      if (c.length > 1 && new Set(c.map((r) => r.dedupe_key)).size > 1) groups.push(c.sort((a, b) => when(b).localeCompare(when(a)) || a.id.localeCompare(b.id)));
    }
  }
  return groups;
}

/** Gives every row of a near-duplicate group the dedupe_key of its newest member, so one card shows. Rows are kept. */
export function collapseNearDuplicates<T extends Row>(rows: T[]): T[] {
  const keyOf = new Map<string, string>();
  for (const g of nearDuplicateGroups(rows)) for (const r of g) keyOf.set(r.id, g[0].dedupe_key);
  return rows.map((r) => (keyOf.has(r.id) && keyOf.get(r.id) !== r.dedupe_key ? { ...r, dedupe_key: keyOf.get(r.id)! } : r));
}
