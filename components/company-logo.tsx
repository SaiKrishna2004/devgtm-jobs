"use client";
import { useState } from "react";

/**
 * One container for every company logo (cards, job page, company block): a rounded square with a thin border and even padding.
 * The picture sits on white so a dark-on-transparent logo is readable in dark mode too. No logo: the same box with a monogram.
 * Our own cached copy (companies.logo_url, a Supabase Storage URL written by ingest); no third-party calls from the browser.
 */
export function CompanyLogo({ name, logoUrl, size = 32 }: { name: string; domain?: string; logoUrl?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size };
  const frame = "flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border";
  if (!logoUrl || failed) {
    return (
      <span style={box} aria-hidden className={`${frame} bg-muted text-xs font-semibold text-muted-foreground`}>
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <span style={{ ...box, padding: Math.round(size / 8) }} className={`${frame} bg-white`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoUrl} alt="" loading="lazy" onError={() => setFailed(true)} className="size-full object-contain" />
    </span>
  );
}
