/**
 * Company logos are fetched ONCE, during ingest, from the company's own domain (or, as a fallback, from Google's favicon
 * service called from our server, not from visitors' browsers), checked, and stored in our public 'logos' bucket.
 * The domains come from our verified company list, never from user input. Nothing here runs in the browser.
 */
export const MAX_LOGO_BYTES = 262_144;
const GOOGLE_FAVICON_HOST = "www.google.com";

/** Where to look, best first. */
export function logoCandidates(domain: string): string[] {
  const d = domain.toLowerCase();
  return [
    `https://${d}/apple-touch-icon.png`,
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(d)}&sz=128`,
    `https://${d}/favicon.ico`,
  ];
}

/** A fetched URL (after redirects) must still be on the company's domain, a subdomain of it, or the one fallback service. */
export function isAllowedLogoUrl(url: string, domain: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== "https:") return false;
  const d = domain.toLowerCase();
  const h = u.hostname.toLowerCase();
  return h === d || h.endsWith(`.${d}`) || h === GOOGLE_FAVICON_HOST || h.endsWith(".gstatic.com");
}

/** Decide by the file's own bytes, never by the server's Content-Type. Raster formats only (no SVG: it can carry script). */
export function sniffImage(b: Uint8Array): { ext: string; mime: string } | null {
  if (b.length < 100 || b.length > MAX_LOGO_BYTES) return null;
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { ext: "png", mime: "image/png" };
  if (at(0, 0xff, 0xd8, 0xff)) return { ext: "jpg", mime: "image/jpeg" };
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return { ext: "gif", mime: "image/gif" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { ext: "webp", mime: "image/webp" };
  if (at(0, 0x00, 0x00, 0x01, 0x00)) return { ext: "ico", mime: "image/x-icon" };
  return null;
}

/** Fetch the first acceptable logo. Returns null when none passes (the site then shows an initial). */
export async function fetchLogo(domain: string): Promise<{ bytes: Uint8Array; ext: string; mime: string } | null> {
  for (const url of logoCandidates(domain)) {
    try {
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(8_000), headers: { "User-Agent": "DevGTMJobs-logo-cache" } });
      if (!res.ok || !isAllowedLogoUrl(res.url || url, domain)) continue;
      const len = Number(res.headers.get("content-length") ?? 0);
      if (len > MAX_LOGO_BYTES) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      const kind = sniffImage(bytes);
      if (kind) return { bytes, ...kind };
    } catch {
      /* next candidate */
    }
  }
  return null;
}
