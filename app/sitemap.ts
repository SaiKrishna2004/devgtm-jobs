import type { MetadataRoute } from "next";
import { jobPath } from "@/components/job-row";
import { getLiveJobs } from "@/lib/jobs";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

/** Home, About, Privacy and every live job (one URL per posting, the page a shared link points to). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const jobs = await getLiveJobs().catch(() => []);
  return [
    { url: `${siteUrl}/`, changeFrequency: "daily", priority: 1 },
    { url: `${siteUrl}/about`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${siteUrl}/privacy`, changeFrequency: "monthly", priority: 0.3 },
    ...jobs.map((j) => ({ url: `${siteUrl}${jobPath(j)}`, lastModified: j.last_verified_at, changeFrequency: "daily" as const, priority: 0.7 })),
  ];
}
