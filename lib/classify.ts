/**
 * Deterministic GTM title classifier (docs/SOURCING.md, layer 3). No AI, fully auditable.
 * Order of the family rules matters: the more specific family is checked first
 * (e.g. "Sales Engineer" is solutions, not sales; "Technical Account Manager" is CS, not sales).
 */
export type RoleFamily =
  | "sales" | "solutions" | "devrel" | "marketing" | "revops" | "customer_success" | "partnerships";
export type Seniority = "entry" | "mid" | "senior" | "lead" | "exec";

// Never GTM, whatever else the title says.
const HARD_EXCLUDE =
  /\b(recruit\w*|talent|legal|counsel|finance|fp&a|accountant|accounting|designer|people|support engineer|technical writer|product (?:manager|management|owner)|(?:technical )?program manager|executive assistant|art director)\b/i;
const HARD_EXCLUDE_CASED = /\b(IT|HR)\b/; // case-sensitive so "it" in prose never matches
// Any "engineer" title is dropped unless it is one of the GTM engineering roles.
const ENGINEER_OK =
  /\b(solutions?|sales|pre-?sales|forward[- ]deployed|deployed|customer|field|gtm|go-to-market|developer relations|devrel|developer advocate)\b/i;
const ENGINEERING_WORDS =
  /\b(software|backend|back-end|frontend|front-end|full[- ]?stack|machine learning|ml|security engineer|platform engineer|site reliability|sre|devops)\b/i;

// Order matters: the more specific family is checked first.
const RULES: Array<[RoleFamily, RegExp]> = [
  // "Operations Manager/Lead/Director" is RevOps whatever team it names (Exa "Operations Manager, Field Engineering"), owner decision 7 Dec 2026.
  ["revops", /\boperations (manager|lead|director)\b|\bcommissions? analyst\b|\b(go-to-market|gtm) data\b/i],
  ["solutions", /\b(solutions? (engineer\w*|architect\w*|consultant\w*)|sales engineer\w*|pre-?sales|forward[- ]deployed|deployed engineer\w*|customer engineer\w*|field engineer\w*)\b/i],
  ["devrel", /\b(developer (advocate|relations|advocacy|evangelist)|devrel|evangelist|community (manager|lead|director|programs?)|head of community|(manager|lead|director|head)[ ,]+(of )?(developer )?community)\b|^community$/i],
  ["revops", /\b(business systems|systems analyst|revenue operations|sales operations|sales ops|revops|gtm (engineer|operations|systems|ops|strategy|enablement|planning)|go-to-market (engineer|operations|systems)|marketing operations|marketing ops|deal desk|deal strategy|(sales|field|technical gtm) enablement|sales strategy|commercial operations|field operations|revenue strateg\w*|gtm\b.*\b(?:strateg\w*|planning|ops|operations))\b/i],
  ["customer_success", /\b(customer success|technical account manage\w*|onboarding|implementation|customer experience)\b/i],
  ["partnerships", /\b(partnerships?|partner (manager|development|alliances?|success|lead|director|sales|gtm|programs?)|alliances?|channel|(?:cloud )?marketplace (?:lead|manager|director))\b/i],
  ["marketing", /\b(marketing|public relations|analyst relations|new media|storytelling|customer advocacy)\b/i],
  ["sales", /\b(account executive|accounts executive|ae|sdr|bdr|sales development|account development|business development|account manager|account management|account director|sales|enterprise (?:account|rep)|key accounts?|mid[- ]market|regional (?:director|vp|vice president)|rvp|renewals?|developer gtm|go-to-market)\b/i],
  ["marketing", /\b(growth|content|brand|demand gen\w*|seo|lifecycle|events?|communications|comms|copywriter|editor)\b/i],
];

export function classifyFamily(title: string): RoleFamily | null {
  const t = title.trim();
  if (!t || HARD_EXCLUDE.test(t) || HARD_EXCLUDE_CASED.test(t)) return null;
  if (/\bengineer\w*\b/i.test(t) && !ENGINEER_OK.test(t)) return null;
  if (ENGINEERING_WORDS.test(t) && !ENGINEER_OK.test(t)) return null;
  for (const [family, re] of RULES) if (re.test(t)) return family;
  return null;
}

// "Manager" is only a lead signal for people/team managers, not for "Account Manager" style titles.
const NON_LEAD_MANAGER =
  /\b(account|success|community|project|program|partner|partnerships?|alliances?|channel|territory|relationship|customer|event|events|content|social|product marketing|lifecycle|marketing|growth|demand gen\w*|seo|brand|communications|implementation|onboarding|technical account|operations|ops) manager\b/i;

export function classifySeniority(title: string): Seniority {
  const t = title.toLowerCase();
  if (/\b(head of|director|vp|vice president|chief|cro|cmo|svp|evp)\b/.test(t)) return "exec";
  if (/\b(intern|internship|junior|jr|associate|entry|graduate|apprentice)\b/.test(t) && !/associate director/.test(t)) return "entry";
  if (/\b(senior|sr)\b/.test(t)) return "senior";
  if (/\b(lead|principal|staff)\b/.test(t)) return "lead";
  if (/\bmanager\b/.test(t) && !NON_LEAD_MANAGER.test(t)) return "lead";
  return "mid";
}

/** Why a title got its family, for the data audit. `weak` = decided by a generic keyword, or the title has a word that often means a non-GTM job. */
const RISKY_WORDS = /\b(analyst|operations|ops|systems|strategy|enablement|program|data|assistant|specialist)\b/i;
export function classifyDetail(title: string): { family: RoleFamily; matched: string; weak: boolean } | null {
  const family = classifyFamily(title);
  if (!family) return null;
  const t = title.trim();
  let matched = "";
  let last = false;
  for (const [f, re] of RULES) {
    if (f === family && re.test(t)) { matched = t.match(re)?.[0] ?? ""; last = f === "marketing" && re === RULES[RULES.length - 1][1]; break; }
  }
  return { family, matched, weak: last || RISKY_WORDS.test(t) };
}

export function classifyTitle(title: string): { family: RoleFamily; seniority: Seniority } | null {
  const family = classifyFamily(title);
  return family ? { family, seniority: classifySeniority(title) } : null;
}
