"use client";
import { useState } from "react";

/** companies.logo_url, else Google favicon for the domain (128px), else a monogram. */
export function CompanyLogo({ name, domain, logoUrl, size = 32 }: { name: string; domain: string; logoUrl?: string | null; size?: number }) {
  const sources = [logoUrl, `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`].filter(Boolean) as string[];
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
