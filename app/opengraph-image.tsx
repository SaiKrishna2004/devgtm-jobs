import { ogCard, OG_SIZE } from "@/lib/og-card";
import { getStats } from "@/lib/jobs";

export const alt = "DevGTM Jobs: GTM jobs at dev-tool and infra companies";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image() {
  const { roles, companies } = await getStats().catch(() => ({ roles: 0, companies: 0 }));
  return ogCard({ eyebrow: "DevGTM Jobs", title: "GTM jobs at dev-tool and infra companies", badge: roles ? `${roles.toLocaleString("en-US")} live roles at ${companies} companies · verified daily` : "Verified live, daily" });
}
