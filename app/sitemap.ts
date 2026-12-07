import type { MetadataRoute } from "next";
import { jobPath } from "@/components/job-row";
import { createClient } from "@supabase/supabase-js";
import { getCompanySlugs } from "@/lib/jobs";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

/** Every live job's id, title and last check, read a page at a time from the live_jobs view (one URL per posting). */
async function liveJobs(): Promise<{ id: string; title: string; last_verified_at: string }[]> {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const out: { id: string; title: string; last_verified_at: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("live_jobs").select("id, title, last_verified_at").order("id").range(from, from + 999);
    if (error) throw new Error("sitemap read failed");
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Home, About, Privacy and every live job (one URL per posting, the page a shared link points to). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [jobs, companies] = await Promise.all([liveJobs().catch(() => []), getCompanySlugs().catch(() => [] as string[])]);
  return [
    { url: `${siteUrl}/`, changeFrequency: "daily", priority: 1 },
    { url: `${siteUrl}/about`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${siteUrl}/privacy`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${siteUrl}/terms`, changeFrequency: "monthly", priority: 0.3 },
    ...companies.map((s) => ({ url: `${siteUrl}/companies/${s}`, changeFrequency: "daily" as const, priority: 0.6 })),
    ...jobs.map((j) => ({ url: `${siteUrl}${jobPath(j)}`, lastModified: j.last_verified_at, changeFrequency: "daily" as const, priority: 0.7 })),
  ];
}
