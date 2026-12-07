import { ogCard, OG_SIZE } from "@/lib/og-card";
import { getCompany, getFeed, parseFilters } from "@/lib/jobs";

export const alt = "GTM jobs at a dev-tool company on DevGTM Jobs";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const c = /^[a-z0-9][a-z0-9-]{0,59}$/.test(slug) ? await getCompany(slug).catch(() => null) : null;
  if (!c) return ogCard({ eyebrow: "GTM jobs", title: "GTM jobs at dev-tool and infra companies", badge: "Verified live, daily" });
  const total = await getFeed(parseFilters({ company: c.slug })).then((f) => f.total).catch(() => 0);
  return ogCard({
    eyebrow: "GTM jobs",
    title: c.name,
    lines: [c.one_liner ?? c.category ?? ""].filter(Boolean).map((l) => l.slice(0, 90)),
    badge: total > 0 ? `${total} open GTM role${total === 1 ? "" : "s"}` : "Verified live, daily",
  });
}
