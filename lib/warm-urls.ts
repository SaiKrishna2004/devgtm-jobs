/**
 * The feed pages worth warming after every ingest, so a real visitor rarely meets a cold one: home, every role family, the biggest
 * countries, remote, each region, and the two sorts people use. Paths only; the caller adds the site. `countries` is the facet from the
 * unfiltered feed (name -> count). At most `max` URLs.
 */
export const FAMILIES = ["sales", "solutions", "devrel", "marketing", "revops", "customer_success", "partnerships"] as const;
export const REGIONS = ["north_america", "emea", "apac"] as const;

export function warmPaths(countries: Record<string, number>, max = 24): string[] {
  const top = Object.entries(countries).filter(([c]) => c && c !== "Anywhere").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6).map(([c]) => c);
  const paths = [
    "/",
    ...FAMILIES.map((f) => `/?family=${f}`),
    ...top.map((c) => `/?country=${encodeURIComponent(c)}`),
    "/?workplace=remote",
    ...REGIONS.map((r) => `/?region=${r}`),
    "/?sort=salary",
    "/?salary=1",
  ];
  return [...new Set(paths)].slice(0, Math.max(1, max));
}
