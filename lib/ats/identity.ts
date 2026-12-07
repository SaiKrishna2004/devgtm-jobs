/** Board identity (layer 1d), the parts that are pure so they can be tested against real responses. Used by scripts/verify-sources.ts. */
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
export const hostOn = (host: string, domain: string) => host === domain || host.endsWith("." + domain);
export function nameMatches(boardName: string, ours: string) {
  const a = norm(boardName), b = norm(ours);
  return a.length > 0 && b.length > 0 && (a === b || a.includes(b) || b.includes(a));
}

type RecruiteeOfferLite = { company_name?: string; careers_url?: string };

/**
 * Recruitee: every offer's company_name must match ours, and every public link must be on our domain or on Recruitee itself.
 * A Dutch care provider called "Prisma" owns prisma.recruitee.com; its offers carry the name "Prisma" but link to its own site, so it is
 * not Prisma the database toolkit (prisma.io).
 */
export function recruiteeIdentity(offers: RecruiteeOfferLite[], name: string, domain: string): { ok: boolean; nameOk: boolean; note: string } {
  const names = new Set(offers.map((o) => o.company_name ?? ""));
  const nameOk = offers.length > 0 && [...names].every((n) => nameMatches(n, name));
  const hosts = new Set<string>();
  for (const o of offers) { try { hosts.add(new URL(o.careers_url ?? "").hostname.toLowerCase()); } catch { /* skip */ } }
  const offDomain = [...hosts].filter((h) => !hostOn(h, domain) && !h.endsWith(".recruitee.com"));
  const ok = nameOk && offDomain.length === 0;
  return { ok, nameOk, note: `board "${[...names].join("/")}", job links ${[...hosts].join("/") || "none"}${ok ? "" : ` (expected ${name} / ${domain})`}` };
}

/** SmartRecruiters: every posting names the company that owns it; an unknown id returns an empty list, which is not an identity. */
export function smartRecruitersIdentity(posts: { company?: { name?: string } }[], name: string): { ok: boolean; nameOk: boolean; note: string } {
  const names = new Set(posts.map((p) => p.company?.name ?? ""));
  const nameOk = posts.length > 0 && [...names].every((n) => nameMatches(n, name));
  return { ok: nameOk, nameOk, note: `board "${[...names].join("/")}"${nameOk ? "" : ` (expected ${name})`}` };
}
