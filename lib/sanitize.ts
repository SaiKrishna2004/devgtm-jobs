import sanitizeHtml from "sanitize-html";

/** docs/SECURITY.md §4: allowlist only; links get rel="nofollow noopener noreferrer". */
export function sanitizeJobHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "ul", "ol", "li", "strong", "em", "a", "h2", "h3", "h4", "br"],
    allowedAttributes: { a: ["href", "rel", "target"] },
    allowedSchemes: ["https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      b: "strong",
      i: "em",
      h1: "h2",
      h5: "h4",
      h6: "h4",
      a: (_tag, attribs) => ({
        tagName: "a",
        attribs: { href: attribs.href ?? "", rel: "nofollow noopener noreferrer", target: "_blank" },
      }),
    },
  }).trim();
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&#x27;": "'" };

/** Plain text of (already sanitized or raw) HTML, for the regex fact extractors. */
export function htmlToText(html: string): string {
  const spaced = html.replace(/<\/(p|li|h[1-6]|div|ul|ol)>|<br\s*\/?>/gi, "\n");
  const stripped = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} });
  return stripped
    .replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/g, (m) => ENTITIES[m] ?? m)
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

const ATS_HOSTS = new Set([
  "jobs.ashbyhq.com",
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "jobs.lever.co",
  "jobs.smartrecruiters.com",
  "apply.workable.com",
]);
const ATS_HOST_SUFFIXES = [".recruitee.com"];

/** Layer 2: apply_url must be https, on the ATS domain or the company's own domain. */
export function isAllowedApplyUrl(url: string | null | undefined, companyDomain: string): boolean {
  if (!url) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  const d = companyDomain.toLowerCase();
  return ATS_HOSTS.has(host) || ATS_HOST_SUFFIXES.some((x) => host.endsWith(x) && host.length > x.length) || host === d || host.endsWith("." + d);
}
