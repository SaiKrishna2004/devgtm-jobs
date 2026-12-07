/** Regex fact extraction at ingest (docs/SOURCING.md). No AI cost, unit-tested in facts.test.ts. */

import { vetPay } from "./pay";

export type Region = "north_america" | "emea" | "apac" | "latam" | "global";
export type Workplace = "remote" | "hybrid" | "onsite" | "unknown";
export type SalaryBasis = "base" | "ote";
/** `basis`: what the figure is. Absent/null = the source does not say (shown without a label). */
export type Salary = { min: number; max: number; currency: string; period: "year" | "month" | "hour"; basis?: SalaryBasis | null };

const REGION_PATTERNS: Array<[Exclude<Region, "global">, RegExp]> = [
  ["north_america", /\b(us|usa|u\.s\.|united states|canada|north america|amer|americas|new york|nyc|san francisco|sf|bay area|seattle|austin|boston|chicago|denver|los angeles|toronto|vancouver|atlanta|remote[- ]us)\b/i],
  ["emea", /\b(uk|u\.k\.|united kingdom|emea|europe|european|eu|london|germany|berlin|munich|france|paris|ireland|dublin|netherlands|amsterdam|spain|madrid|sweden|stockholm|switzerland|zurich|poland|portugal|lisbon|israel|tel aviv|dubai|uae|middle east|africa)\b/i],
  ["apac", /\b(apac|asia|india|bangalore|bengaluru|mumbai|delhi|singapore|australia|sydney|melbourne|japan|tokyo|korea|seoul|new zealand|hong kong)\b/i],
  ["latam", /\b(latam|latin america|brazil|brasil|sao paulo|são paulo|mexico|argentina|colombia|chile)\b/i],
];
// Explicit region words only (no city names), used when scanning a long description.
const EXPLICIT: Array<[Exclude<Region, "global">, RegExp]> = [
  ["north_america", /\b(north america|united states|u\.s\.|canada)\b/i],
  ["emea", /\b(emea|europe|united kingdom)\b/i],
  ["apac", /\b(apac|asia[- ]pacific)\b/i],
  ["latam", /\b(latam|latin america)\b/i],
];
const GLOBAL = /\b(anywhere|worldwide|world-wide|global(?:ly)?|any location)\b/i;

function single(patterns: typeof REGION_PATTERNS, text: string): Region | null {
  const hits = patterns.filter(([, re]) => re.test(text)).map(([r]) => r);
  return hits.length === 1 ? hits[0] : null; // ambiguous or unknown -> null, never a guess
}

export function extractRegion(location: string | null, description: string): Region | null {
  const loc = location ?? "";
  if (GLOBAL.test(loc) && !REGION_PATTERNS.some(([, re]) => re.test(loc))) return "global";
  const fromLoc = single(REGION_PATTERNS, loc);
  if (fromLoc) return fromLoc;
  if (loc && REGION_PATTERNS.filter(([, re]) => re.test(loc)).length > 1) return null;
  if (/\b(work from anywhere|anywhere in the world|worldwide)\b/i.test(description)) return "global";
  return single(EXPLICIT, description.slice(0, 3000));
}

export function extractWorkplace(location: string | null, hint: string | null, description: string): Workplace {
  const h = (hint ?? "").toLowerCase();
  if (/hybrid/.test(h)) return "hybrid";
  if (/remote/.test(h)) return "remote";
  if (/on-?site|in[- ]office|office/.test(h)) return "onsite";
  const loc = (location ?? "").toLowerCase();
  if (/\bhybrid\b/.test(loc)) return "hybrid";
  if (/\bremote\b/.test(loc)) return "remote";
  if (/\bhybrid\b/i.test(description.slice(0, 1500))) return "hybrid";
  return "unknown";
}

export function extractFounding(title: string, description: string): boolean {
  if (/\bfounding\b/i.test(title)) return true;
  const first = description.slice(0, 600);
  return /\b(first (?:sales|marketing|gtm|go-to-market|devrel|developer relations|growth|customer success|solutions)?\s*hire|employee\s*(?:#|number|no\.?)\s*\d+|founding (?:ae|sdr|account|sales|marketing|gtm|devrel|solutions|team member))\b/i.test(first);
}

export function extractYearsMin(description: string): number | null {
  const marker = description.search(/\b(requirements|qualifications|what you(?:'|’)?ll bring|what we(?:'|’)?re looking for|about you|you have|you(?:'|’)ll have)\b/i);
  const scope = marker >= 0 ? description.slice(marker) : description;
  const m = scope.match(/\b(\d{1,2})\s*(?:\+|(?:-|–|—|to)\s*\d{1,2}\+?)?\s*years?\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 0 && n <= 30 ? n : null;
}

export function extractVisa(description: string): boolean | null {
  if (/\b(?:not|unable to|cannot|can(?:'|’)t|do not|don(?:'|’)t|won(?:'|’)t)\s+(?:\w+\s+)?(?:offer|provide|sponsor)\w*\s+(?:\w+\s+){0,3}(?:visa|work (?:permit|authorization))/i.test(description)) return false;
  if (/\bno (?:visa )?sponsorship\b/i.test(description)) return false;
  if (/\bnot\s+(?:generally\s+)?eligible\s+for\s+(?:new\s+)?(?:visa|work)\s+sponsorship/i.test(description)) return false;
  if (/\b(?:not|unable to|cannot|can(?:'|’)t)\s+(?:\w+\s+){0,2}sponsor\w*\s+(?:\w+\s+){0,3}(?:visas?|work (?:permit|authorization))/i.test(description)) return false;
  if (/\bvisa sponsorship (?:is )?(?:available|provided|offered)\b/i.test(description)) return true;
  if (/\b(?:we|will)\s+(?:offer|provide|sponsor)\w*\s+(?:\w+\s+){0,2}visa/i.test(description)) return true;
  return null;
}

const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([kK])?`;
const CUR = String.raw`(\$|£|€|USD|EUR|GBP|CAD|AUD|INR)\s?`;
const RANGE = new RegExp(`${CUR}${NUM}\\s*(?:-|–|—|to|and)\\s*(?:${CUR})?${NUM}`, "i");
const CUR_CODE: Record<string, string> = { "$": "USD", "£": "GBP", "€": "EUR" };

function toNum(n: string, k?: string): number {
  const v = parseFloat(n.replace(/,/g, ""));
  return Math.round(k ? v * 1000 : v);
}

// Words that mean the range is NOT this job's pay (a customer's ARR, a deal size, a budget...).
const NOT_PAY = /\b(ARR|ACV|MRR|ARPA|revenue|quota|budget|portfolio|deal size|spend|raised|funding|valuation|customers?|accounts?)\b/i;
const PAY_WORDS = /\b(salary|base pay|base|compensation|pay range|pay band|annual|per year|a year|per annum|per hour|per month|OTE|on[- ]target|total cash|wage)\b|\/ ?(?:yr|hr|year|hour|month)/i;
// "$" alone is ambiguous when the job is somewhere that also uses a dollar.
const OTHER_DOLLAR = /\b(canada|canadian|australia|new zealand|singapore|hong kong|mexico|argentina|chile|colombia)\b/i;

/**
 * Fallback when the ATS has no structured pay: a "$150,000 - $200,000" style range, but ONLY next to pay words and never
 * next to ARR/revenue/budget words (n8n's "typically EUR 20k-50k ARR" for customer accounts is not a salary), and never a
 * bare "$" in a country with its own dollar. An OTE figure is kept but marked basis "ote" (lib/pay.ts).
 */
export function extractSalary(text: string, location?: string | null): Salary | null {
  const m = text.match(RANGE);
  if (!m) return null;
  const at = m.index ?? 0;
  const near = text.slice(Math.max(0, at - 80), at + m[0].length + 80);
  const tight = text.slice(Math.max(0, at - 30), at + m[0].length + 30);
  if (NOT_PAY.test(tight) || !PAY_WORDS.test(near)) return null;
  if (m[1] === "$" && location && OTHER_DOLLAR.test(location)) return null;
  const currency = CUR_CODE[m[1]] ?? m[1].toUpperCase();
  const min = toNum(m[2], m[3]);
  const max = toNum(m[5], m[6]);
  if (!(min > 0) || max < min) return null;
  const around = near.toLowerCase();
  const ctx = { label: near };
  if (/(per hour|\/ ?hr|\/ ?hour|hourly)/.test(around) && max < 1000) return vetPay({ min, max, currency, period: "hour" }, ctx);
  if (min < 20000) return null; // too small to be a yearly salary, avoids "$10-20 million" style noise
  return vetPay({ min, max, currency, period: /(per month|\/ ?month|monthly)/.test(around) ? "month" : "year" }, ctx);
}
