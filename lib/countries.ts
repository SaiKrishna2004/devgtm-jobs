/**
 * Countries from an ATS location string, deterministic (no AI, no network). Parsed at ingest into jobs.countries and
 * filtered in memory in the feed. Rule: if a place is not in the tables below we add nothing (the job simply has no
 * country), never a guess. "Anywhere" (shown "Anywhere (remote)") only when the posting says so.
 */
export const ANYWHERE = "Anywhere";

const US = "United States";
const UK = "United Kingdom";

const US_STATES = [
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware", "florida", "georgia", "hawaii", "idaho", "illinois",
  "indiana", "iowa", "kansas", "kentucky", "louisiana", "maine", "maryland", "massachusetts", "michigan", "minnesota", "mississippi", "missouri", "montana",
  "nebraska", "nevada", "new hampshire", "new jersey", "new mexico", "new york", "north carolina", "north dakota", "ohio", "oklahoma", "oregon", "pennsylvania",
  "rhode island", "south carolina", "south dakota", "tennessee", "texas", "utah", "vermont", "virginia", "washington", "west virginia", "wisconsin", "wyoming",
  "district of columbia", "washington dc", "washington d.c.", "dc",
];
const US_ABBR = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
const CA_ABBR = new Set(["ON", "BC", "AB", "QC", "MB", "NS", "NB", "SK"]);

const PLACES: Record<string, string[]> = {
  [US]: ["united states of america", "united states", "usa", "u.s.a.", "u.s.", "us", "western us", ...US_STATES,
    "san francisco bay area", "san francisco", "sf", "san mateo", "foster city", "palo alto", "mountain view", "new york city", "nyc", "boston", "austin", "seattle", "chicago", "denver", "atlanta", "miami", "dallas", "houston", "phoenix", "los angeles", "san diego", "san jose", "philadelphia", "detroit", "nashville", "charlotte", "raleigh", "tampa", "minneapolis", "las vegas", "salt lake city", "pittsburgh", "cincinnati", "madison", "portland", "boulder", "brooklyn"],
  [UK]: ["united kingdom", "great britain", "uk", "england", "scotland", "wales", "northern ireland", "london", "manchester", "edinburgh", "bristol", "cambridge", "birmingham", "glasgow"],
  Canada: ["canada", "toronto", "montreal", "ottawa", "winnipeg", "vancouver", "calgary", "ontario", "alberta", "quebec", "manitoba", "british columbia"],
  Germany: ["germany", "berlin", "munich", "hamburg", "frankfurt", "cologne"],
  Ireland: ["republic of ireland", "ireland", "dublin"],
  France: ["france", "paris"],
  Netherlands: ["the netherlands", "netherlands", "amsterdam", "rotterdam"],
  Spain: ["spain", "madrid", "barcelona"],
  Portugal: ["portugal", "lisbon", "porto"],
  Italy: ["italy", "milan", "rome"],
  Sweden: ["sweden", "stockholm"],
  Denmark: ["denmark", "copenhagen"],
  Norway: ["norway", "oslo"],
  Finland: ["finland", "helsinki"],
  Poland: ["poland", "warsaw", "krakow"],
  Austria: ["austria", "vienna"],
  Switzerland: ["switzerland", "zurich", "geneva"],
  Belgium: ["belgium", "brussels"],
  Israel: ["israel", "tel aviv"],
  "United Arab Emirates": ["united arab emirates", "uae", "dubai", "abu dhabi"],
  "Saudi Arabia": ["saudi arabia", "ksa", "riyadh"],
  India: ["india", "bengaluru", "bangalore", "mumbai", "delhi", "hyderabad", "pune", "karnataka", "chennai"],
  Japan: ["japan", "tokyo", "osaka"],
  "South Korea": ["south korea", "korea", "seoul"],
  China: ["china", "beijing", "shanghai", "shenzhen"],
  "Hong Kong": ["hong kong"],
  Singapore: ["singapore"],
  Australia: ["australia", "sydney", "melbourne", "brisbane", "perth"],
  "New Zealand": ["new zealand", "auckland"],
  Indonesia: ["indonesia", "jakarta"],
  Malaysia: ["malaysia", "kuala lumpur"],
  Philippines: ["philippines", "manila"],
  Thailand: ["thailand", "bangkok"],
  Brazil: ["brazil", "sao paulo", "são paulo", "rio de janeiro"],
  Mexico: ["mexico city", "mexico"],
  Colombia: ["colombia", "bogota", "bogotá"],
  Chile: ["chile", "santiago"],
  Argentina: ["argentina", "buenos aires"],
  "South Africa": ["south africa", "johannesburg", "cape town"],
  Nigeria: ["nigeria", "lagos"],
  Kenya: ["kenya", "nairobi"],
};

// Longest phrase first, so "new mexico" wins over "mexico" and "south korea" over "korea".
const LOOKUP: [string, string][] = Object.entries(PLACES)
  .flatMap(([country, words]) => words.map((w) => [w, country] as [string, string]))
  .sort((a, b) => b[0].length - a[0].length);
const phrase = (w: string) => w.replace(/[.]/g, "\\.");
const PLACE_RE = new RegExp(`(?<![a-z])(${LOOKUP.map(([w]) => phrase(w)).join("|")})(?![a-z])`, "g");
const COUNTRY_OF = new Map(LOOKUP);
const EVERYWHERE = /\b(anywhere|worldwide|global(ly)?|international)\b/i;

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Countries named by one location string, in order of appearance, plus "Anywhere" when the posting says it is open everywhere. */
export function parseCountries(location: string | null | undefined): string[] {
  if (!location) return [];
  const out: string[] = [];
  const add = (c: string) => { if (!out.includes(c)) out.push(c); };
  for (const seg of location.split(/[;|\n/]+/)) {
    const raw = fold(seg).trim();
    if (!raw) continue;
    // Uppercase two-letter codes first ("Atlanta, GA", "Toronto, ON"), before the text is lower-cased.
    for (const m of raw.matchAll(/(?<![A-Za-z])([A-Z]{2})(?![A-Za-z])/g)) {
      if (m[1] === "US" || m[1] === "UK") continue; // handled as country names below
      if (US_ABBR.has(m[1])) add(US);
      else if (CA_ABBR.has(m[1])) add("Canada");
    }
    const t = raw.toLowerCase();
    for (const m of t.matchAll(PLACE_RE)) add(COUNTRY_OF.get(m[1])!);
    if (EVERYWHERE.test(t)) add(ANYWHERE);
  }
  if (/^(remote|remote only|fully remote)$/.test(location.toLowerCase().replace(/[^a-z ]/g, "").trim())) add(ANYWHERE);
  // "Remote - International" + a country is still a country job; "Anywhere" only stands when nothing narrower is named.
  return out.length > 1 && out.includes(ANYWHERE) && !EVERYWHERE.test(location) ? out.filter((c) => c !== ANYWHERE) : out;
}

export const COUNTRY_LABEL = (c: string) => (c === ANYWHERE ? "Anywhere (remote)" : c);

/** Every country name this parser can produce, for validating the ?country= URL value. */
export const KNOWN_COUNTRIES: ReadonlySet<string> = new Set([...Object.keys(PLACES), ANYWHERE]);
