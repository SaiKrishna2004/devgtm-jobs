"use client";
import { useState } from "react";

/** Our own cached copy (companies.logo_url, a Supabase Storage URL written by ingest), else a monogram. No third-party calls from the browser. */
export function CompanyLogo({ name, logoUrl, size = 32 }: { name: string; domain?: string; logoUrl?: string | null; size?: number }) {
  const sources = logoUrl ? [logoUrl] : [];
  const [i, setI] = useState(0);
  const box = { width: size, height: size };
  if (i >= sources.length) {
    return (
      <span style={box} aria-hidden className="flex shrink-0 items-center justify-center rounded-md bg-muted font-mono text-xs font-medium text-muted-foreground">
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={sources[i]} alt="" style={box} loading="lazy" onError={() => setI(i + 1)} className="shrink-0 rounded-md border bg-white object-contain p-0.5" />;
}
