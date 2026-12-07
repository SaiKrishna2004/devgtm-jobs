import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// SECURITY.md §8. Next.js needs inline styles; scripts use 'unsafe-inline' until nonces are added.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://va.vercel-scripts.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self'",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://vitals.vercel-insights.com",
  "frame-src https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Resume uploads are up to 5 MB (checked again in the actions); the default Server Action body limit is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // The OG image routes read the Geist font files from disk; make sure Vercel ships them with those functions.
  outputFileTracingIncludes: { "/opengraph-image": ["./lib/og-fonts/**"], "/jobs/[slug]/opengraph-image": ["./lib/og-fonts/**"] },
  // "My applications" became "My jobs" (FIX_QUEUE 36c). Old links and bookmarks keep working, and ?tab=... is carried over.
  async redirects() {
    return [{ source: "/me/applications", destination: "/me/jobs", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
