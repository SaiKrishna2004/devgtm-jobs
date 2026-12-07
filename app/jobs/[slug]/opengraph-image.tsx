import { ogCard, OG_SIZE } from "@/lib/og-card";
import { displayTitle, UUID_RE, FAMILY_LABELS, WORKPLACE_LABELS, ago, locationSummary, payParts } from "@/lib/format";
import { getJobDetail } from "@/lib/jobs";

export const alt = "Job at a dev-tool company on DevGTM Jobs";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const job = UUID_RE.test(slug) ? await getJobDetail(slug.slice(0, 36).toLowerCase()).catch(() => null) : null;
  if (!job) return ogCard({ eyebrow: "GTM jobs", title: "GTM jobs at dev-tool and infra companies", badge: "Verified live, daily" });
  const pay = payParts(job);
  // Always a badge so the layout is the same with or without pay: the exact figure, else how fresh the posting is.
  const badge = pay ? `${pay.text}${pay.basis ? ` ${pay.basis}` : ""}` : job.posted_at ? `Posted ${ago(job.posted_at)}` : "Verified live, daily";
  return ogCard({
    eyebrow: FAMILY_LABELS[job.role_family] ?? "GTM",
    title: displayTitle(job.title),
    lines: [[job.company.name, locationSummary(job.locations), job.workplace !== "unknown" ? WORKPLACE_LABELS[job.workplace] : null].filter(Boolean).join(" · ")],
    badge,
  });
}
