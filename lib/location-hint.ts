import { parseCountries } from "./countries";

/** A bare "Remote" / "Anywhere" / "Distributed" tells a visitor nothing; the title often says where ("Senior Sales Engineer - UK"). */
const GENERIC = /^(remote|anywhere|distributed|worldwide|global|n\/a|-)?$/i;

/** Regions with no single country: kept as text so the card says something true instead of "Anywhere". */
const REGIONS: [RegExp, string][] = [
  [/\bEMEA\b/, "EMEA"], [/\bAPAC\b/, "APAC"], [/\bLATAM\b|\bLatin America\b/i, "Latin America"], [/\bAmericas\b/i, "Americas"],
  [/\bDACH\b/, "Germany; Austria; Switzerland"], [/\bBenelux\b/i, "Netherlands; Belgium"], [/\bNordics?\b/i, "Sweden; Denmark; Norway; Finland"],
  [/\bNorth America\b|\bNA\b/, "United States; Canada"], [/\bANZ\b/, "Australia; New Zealand"],
];

/**
 * Returns the location to store. A real location is returned unchanged. A generic one is replaced by what the title names
 * (a country or city, else a known region). Nothing found: the original, so nothing is invented.
 */
export function refineLocation(location: string | null | undefined, title: string): string | null {
  const loc = (location ?? "").trim();
  if (!GENERIC.test(loc.replace(/[()]/g, "").trim())) return location ?? null;
  const t = title.replace(/\s+/g, " ");
  const named = parseCountries(t).filter((c) => c !== "Anywhere");
  if (named.length) return `Remote; ${named.join("; ")}`;
  for (const [re, label] of REGIONS) if (re.test(t)) return `Remote; ${label}`;
  return location ?? null;
}
