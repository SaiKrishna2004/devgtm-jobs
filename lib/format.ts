import { parseCountries } from "./countries";
import { formatDistanceToNowStrict } from "date-fns";

export const FAMILY_LABELS: Record<string, string> = {
  sales: "Sales",
  solutions: "Solutions & SE",
  devrel: "DevRel & Community",
  marketing: "Marketing & Growth",
  revops: "RevOps & GTM Eng",
  customer_success: "Customer Success",
  partnerships: "Partnerships",
};

export const REGION_LABELS: Record<string, string> = {
  north_america: "North America",
  emea: "EMEA",
  apac: "APAC",
  latam: "LATAM",
  global: "Global",
};

export const WORKPLACE_LABELS: Record<string, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
};

const SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
  CAD: "C$",
  AUD: "A$",
  SGD: "S$",
  JPY: "¥",
};

type Pay = {
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  salary_basis?: string | null;
};

export function hasSalary(p: Pay): boolean {
  return (p.salary_min != null || p.salary_max != null) && !!p.salary_currency;
}

/** "$120k–$160k" for yearly; "$8,000–$10,000/mo", "$40–$60/hr"; "Not disclosed" when missing. */
export function formatSalary(p: Pay): string {
  if (!hasSalary(p)) return "Not disclosed";
  const cur = (p.salary_currency as string).toUpperCase();
  const sym = SYMBOLS[cur] ?? `${cur} `;
  const period = p.salary_period ?? "year";
  const num = (n: number) =>
    period === "year"
      ? `${sym}${n >= 1000 ? Math.round(n / 1000) : n}${n >= 1000 ? "k" : ""}`
      : `${sym}${n.toLocaleString("en-US")}`;
  const lo = p.salary_min;
  const hi = p.salary_max;
  const range =
    lo != null && hi != null && lo !== hi ? `${num(lo)}–${num(hi)}` : num((lo ?? hi) as number);
  const unit = period === "month" ? `${range}/mo` : period === "hour" ? `${range}/hr` : range;
  return p.salary_basis === "ote" ? `${unit} OTE` : p.salary_basis === "base" ? `${unit} base` : unit;
}

export function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  const s = formatDistanceToNowStrict(t, { addSuffix: false, roundingMethod: "floor" });
  return s.replace(/ seconds?/, "s").replace(/ minutes?/, "m").replace(/ hours?/, "h").replace(/ days?/, "d").replace(/ months?/, "mo").replace(/ years?/, "y") + " ago";
}

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export const REO_URL = (campaign: "header" | "inline" | "tracker" | "about") =>
  `https://www.reo.dev/?utm_source=devgtm_jobs&utm_medium=banner&utm_campaign=${campaign}`;

export const NEW_WINDOW_MS = 48 * 3600 * 1000;

const WORKPLACE_WORDS = new Set(["remote", "hybrid", "onsite", "on site", "in office"]);

/** Split one ATS location string ("A, USA; B, USA | C") into clean places; bare "Remote"/"Hybrid" are the workplace chip, not a place. */
export function splitLocations(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(/[;|\n]+/)) {
    // "Illinois, USA, Remote" -> "Illinois, USA": the workplace shows once, as its own chip.
    const t = part.trim().replace(/\s+/g, " ").replace(/[\s,\-–(]+(remote|hybrid|on-?site)\)?$/i, "");
    if (!t) continue;
    if (WORKPLACE_WORDS.has(t.toLowerCase().replace(/[^a-z ]/g, "").trim())) continue;
    if (!out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out;
}

export const NO_LOCATION = "Location not listed";

/** "Chicago, USA +4 more". A card never shows an empty location: no places means "Location not listed". */
export function locationSummary(locations: string[]): string {
  if (locations.length === 0) return NO_LOCATION;
  return locations.length === 1 ? locations[0] : `${locations[0]} +${locations.length - 1} more`;
}

/** 48123 -> "48k", 4812 -> "4.8k", 812 -> "812". */
export function compactCount(n: number): string {
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(Math.round(n / 100) / 10).toString().replace(/\.0$/, "")}k`;
  return String(n);
}

/**
 * How a job's pay is shown. The native figure ("€144k–€198k") is exact and never gets "≈"; only the USD conversion is
 * approximate, so it is a separate small value ("≈ $214k") with a tooltip. USD pay has no conversion line.
 */
export function payParts(p: Pay & { pay_usd?: number | null; pay_converted?: boolean }): { text: string; basis: "OTE" | "base" | null; usd: string | null; tooltip: string | null } | null {
  if (!hasSalary(p)) return null;
  const basis = p.salary_basis === "ote" ? "OTE" : p.salary_basis === "base" ? "base" : null;
  const text = formatSalary({ ...p, salary_basis: null });
  if (!p.pay_converted || !p.pay_usd) return { text, basis, usd: null, tooltip: null };
  const k = Math.round(p.pay_usd / 1000);
  return { text, basis, usd: `≈ $${k}k`, tooltip: `≈ $${k}k a year in USD at the latest daily rate (approx.). The ${p.salary_currency?.toUpperCase()} figure is exact.` };
}

const LOCATION_WORDS = new Set(("remote hybrid onsite on site in office flexible east west north south central northeast southeast northwest southwest coast mid atlantic bay area dmv emea apac apj amer namer latam eu europe us usa uk ca norben nordics benelux region area or and of the").split(" "));
const isLocationish = (seg: string) => {
  const t = seg.trim();
  if (!t) return true; // an empty piece ("Remote |") goes with its neighbours
  if (parseCountries(t).length > 0) return true;
  const words = t.toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => LOCATION_WORDS.has(w));
};

/**
 * The title as shown to people. ATS titles often end with " | Remote | Netherlands" or "| East Coast | Remote", which the
 * meta line already says. Trailing location/workplace segments are dropped (display only; the stored title is untouched);
 * a segment that is not a place ("| Enterprise") stays, and a title never shrinks to nothing. Runs of spaces collapse.
 */
export function displayTitle(raw: string): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean.includes("|")) return clean;
  const parts = clean.split(/\s*\|\s*/);
  while (parts.length > 1 && isLocationish(parts[parts.length - 1])) parts.pop();
  const out = parts.join(" | ").trim();
  return out.length >= 3 && !(parts[0].split(" ").length <= 2 && isLocationish(parts[0])) ? out : clean;
}

/** "Grafana Labs" -> "Grafana Labs'", "Vercel" -> "Vercel's". */
export const possessive = (name: string) => (/s$/i.test(name.trim()) ? `${name}'` : `${name}'s`);
