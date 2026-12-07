/**
 * Layer 1 of docs/SOURCING.md: is this a genuine dev-tool company with a live ATS board?
 * Reads data/companies.seed.json, runs 4 checks per company (GitHub org, docs site, ATS board, board identity),
 * admits a company only with a live ATS board (mandatory: that is where jobs come from) PLUS at least one
 * dev-tool signal (GitHub org or docs site). Writes data/companies.verified.json + data/verify-report.md.
 * Only public endpoints. GITHUB_TOKEN (optional, local only) raises the GitHub rate limit.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { hostOn, nameMatches, norm, recruiteeIdentity, smartRecruitersIdentity } from "../lib/ats/identity";

try {
  process.loadEnvFile(resolve(process.cwd(), ".env.local"));
} catch {
  /* env file is optional for this script */
}

type Ats = "ashby" | "greenhouse" | "lever" | "smartrecruiters" | "recruitee";
type Seed = {
  name: string;
  slug: string;
  domain: string;
  website: string;
  category: string;
  github_org: string | null;
  docs_url: string | null;
  one_liner: string;
  ats: string;
  ats_slug: string;
  identity_override?: string; // human-reviewed evidence that the board is ours despite a name/site mismatch (shown in the report)
};

const UA = "DevGTM-Jobs/1.0 (source verification; +https://github.com)";
const DELAY_MS = 300;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string, headers: Record<string, string> = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12_000);
  try {
    return await fetch(url, {
      headers: { "User-Agent": UA, Accept: "*/*", ...headers },
      redirect: "follow",
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(t);
  }
}

// ---- ATS detection -------------------------------------------------------
const ATS_URLS: Record<Ats, (s: string) => string> = {
  ashby: (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}`,
  greenhouse: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`,
  lever: (s) => `https://api.lever.co/v0/postings/${s}?mode=json`,
  smartrecruiters: (s) => `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(s)}/postings?limit=100`,
  recruitee: (s) => `https://${/^[a-z0-9][a-z0-9-]{0,62}$/.test(s) ? s : "invalid-slug"}.recruitee.com/api/offers/`,
};

function countJobs(ats: Ats, body: unknown): number {
  if (ats === "lever") return Array.isArray(body) ? body.length : 0;
  if (ats === "smartrecruiters") { const c = (body as { content?: unknown[] })?.content; return Array.isArray(c) ? c.length : 0; }
  if (ats === "recruitee") { const o = (body as { offers?: unknown[] })?.offers; return Array.isArray(o) ? o.length : 0; }
  const jobs = (body as { jobs?: unknown[] })?.jobs;
  return Array.isArray(jobs) ? jobs.length : 0;
}

async function detectAts(slug: string, hint: string) {
  const order = (["ashby", "greenhouse", "lever", "smartrecruiters", "recruitee"] as Ats[]).sort((a) =>
    a === hint ? -1 : 0,
  );
  const tried: string[] = [];
  for (const ats of order) {
    try {
      const res = await get(ATS_URLS[ats](slug));
      if (!res.ok) {
        tried.push(`${ats}:${res.status}`);
        continue;
      }
      const n = countJobs(ats, await res.json());
      tried.push(`${ats}:${n} jobs`);
      if (n > 0) return { ats, jobs: n, note: tried.join(", ") };
    } catch {
      tried.push(`${ats}:error`);
    }
    await sleep(100);
  }
  return { ats: null, jobs: 0, note: tried.join(", ") };
}

// ---- GitHub --------------------------------------------------------------
async function checkGithub(org: string | null) {
  if (!org) return { ok: false, note: "no github_org" } as const;
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    const res = await get(`https://api.github.com/orgs/${org}`, headers);
    if (res.status === 403 || res.status === 429) return { ok: false, note: "rate limited" } as const;
    if (!res.ok) return { ok: false, note: `org ${res.status}` } as const;
    const o = (await res.json()) as { public_repos: number; followers: number };
    // Stars of the top public repo (first 100 most recently pushed repos is enough in practice).
    let stars: number | null = null;
    const rr = await get(
      `https://api.github.com/orgs/${org}/repos?type=public&per_page=100&sort=pushed`,
      headers,
    );
    if (rr.ok) {
      const repos = (await rr.json()) as { stargazers_count: number; fork: boolean }[];
      const own = repos.filter((r) => !r.fork).map((r) => r.stargazers_count);
      stars = own.length ? Math.max(...own) : null;
    }
    return {
      ok: o.public_repos > 0,
      note: `${o.public_repos} repos, ${o.followers} followers`,
      stars,
    } as const;
  } catch {
    return { ok: false, note: "error" } as const;
  }
}

// ---- Docs ----------------------------------------------------------------
async function checkDocs(url: string | null) {
  if (!url) return { ok: false, note: "no docs_url" };
  try {
    const res = await get(url);
    return { ok: res.status === 200, note: String(res.status) };
  } catch {
    return { ok: false, note: "error" };
  }
}

// ---- Board identity (layer 1d) ----------------------------------------------
// A slug on an ATS is first come, first served: the "axiom" Greenhouse board is Axiom Law, not axiom.co.
// So the board must prove it belongs to THIS company: its name matches AND its own links point at our domain.
const ATS_HOSTS = new Set(["jobs.ashbyhq.com", "boards.greenhouse.io", "job-boards.greenhouse.io", "jobs.lever.co"]);

// Do the board's own job texts point at our domain or GitHub org? (Axiom Law's never mention axiom.co.)
async function ownMentions(c: Seed, ats: Ats): Promise<number> {
  const url = ats === "greenhouse" ? `${ATS_URLS.greenhouse(c.ats_slug)}?content=true` : ATS_URLS[ats](c.ats_slug);
  const body = ((await (await get(url)).text()) ?? "").toLowerCase();
  const jobs = (JSON.parse(body.length ? body : "{}") as { jobs?: unknown[]; offers?: unknown[]; content?: unknown[] } | unknown[]);
  const list = Array.isArray(jobs) ? jobs : jobs.jobs ?? jobs.offers ?? jobs.content ?? [];
  const needles = [c.domain.toLowerCase(), c.github_org ? `github.com/${c.github_org.toLowerCase()}` : ""].filter(Boolean);
  return list.filter((j) => needles.some((n) => JSON.stringify(j).includes(n))).length;
}

async function checkIdentityCore(c: Seed, ats: Ats | null): Promise<{ ok: boolean; note: string; nameOk?: boolean }> {
  if (!ats) return { ok: false, note: "no board" };
  try {
    if (ats === "ashby") {
      const res = await fetch("https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiOrganizationFromHostedJobsPageName", {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": UA },
        body: JSON.stringify({
          operationName: "ApiOrganizationFromHostedJobsPageName",
          variables: { organizationHostedJobsPageName: c.ats_slug, searchContext: "JobBoard" },
          query:
            "query ApiOrganizationFromHostedJobsPageName($organizationHostedJobsPageName: String!, $searchContext: OrganizationSearchContext) { organization: organizationFromHostedJobsPageName(organizationHostedJobsPageName: $organizationHostedJobsPageName, searchContext: $searchContext) { name publicWebsite } }",
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const org = ((await res.json()) as { data?: { organization?: { name?: string; publicWebsite?: string } | null } }).data?.organization;
      if (!org?.name) return { ok: false, nameOk: true, note: "Ashby org lookup returned nothing" };
      let site = "";
      try { site = new URL(org.publicWebsite ?? "").hostname.replace(/^www\./, ""); } catch { /* none */ }
      const nameOk = nameMatches(org.name, c.name);
      const siteOk = site !== "" && hostOn(site, c.domain);
      return {
        ok: nameOk && siteOk,
        nameOk,
        note: `board "${org.name}", site ${site || "none"}${nameOk && siteOk ? "" : ` (expected ${c.name} / ${c.domain})`}`,
      };
    }
    if (ats === "greenhouse") {
      const [b, j] = await Promise.all([
        get(`https://boards-api.greenhouse.io/v1/boards/${c.ats_slug}`),
        get(`https://boards-api.greenhouse.io/v1/boards/${c.ats_slug}/jobs`),
      ]);
      const name = ((await b.json()) as { name?: string }).name ?? "";
      const jobs = ((await j.json()) as { jobs?: { absolute_url?: string }[] }).jobs ?? [];
      const hosts = new Set<string>();
      for (const x of jobs) { try { hosts.add(new URL(x.absolute_url ?? "").hostname.toLowerCase()); } catch { /* skip */ } }
      const custom = [...hosts].filter((h) => !ATS_HOSTS.has(h));
      const offDomain = custom.filter((h) => !hostOn(h, c.domain));
      const nameOk = nameMatches(name, c.name);
      // Custom-domain job links must be ours. ATS-hosted links alone are accepted on the name match.
      const ok = nameOk && offDomain.length === 0;
      return { ok, nameOk, note: `board "${name}", job links ${[...hosts].join("/") || "none"}${ok ? "" : ` (expected ${c.name} / ${c.domain})`}` };
    }
    if (ats === "recruitee") {
      const offers = ((await (await get(ATS_URLS.recruitee(c.ats_slug))).json()) as { offers?: { company_name?: string; careers_url?: string }[] }).offers ?? [];
      return recruiteeIdentity(offers, c.name, c.domain);
    }
    if (ats === "smartrecruiters") {
      const posts = ((await (await get(ATS_URLS.smartrecruiters(c.ats_slug))).json()) as { content?: { company?: { name?: string } }[] }).content ?? [];
      return smartRecruitersIdentity(posts, c.name);
    }
    // Lever: names are in the page title only; require our domain or name in the posting links/text.
    const res = await get(`https://api.lever.co/v0/postings/${c.ats_slug}?mode=json`);
    const posts = (await res.json()) as { hostedUrl?: string; descriptionPlain?: string }[];
    const mentions = posts.slice(0, 10).filter((p) => norm(p.descriptionPlain ?? "").includes(norm(c.name))).length;
    return { ok: mentions >= Math.min(3, posts.length), note: `${mentions}/10 postings name ${c.name}` };
  } catch {
    return { ok: false, note: "identity check error" };
  }
}

async function checkIdentity(c: Seed, ats: Ats | null) {
  const r = await checkIdentityCore(c, ats);
  if (r.ok || !ats) return r;
  // Second evidence: the board's own job texts link to our domain or GitHub org (covers renames like railway.app -> railway.com).
  if (r.nameOk !== false) {
    try {
      const n = await ownMentions(c, ats);
      if (n > 0) return { ok: true, note: `${r.note}; but ${n} job text(s) cite ${c.domain} or our GitHub org` };
    } catch { /* fall through */ }
  }
  if (c.identity_override) return { ok: true, note: `${r.note}; MANUALLY REVIEWED: ${c.identity_override}` };
  return r;
}

// ---- Main ----------------------------------------------------------------
async function main() {
  const seed = JSON.parse(readFileSync("data/companies.seed.json", "utf8")) as { companies: Seed[] };
  if (!process.env.GITHUB_TOKEN) console.warn("! GITHUB_TOKEN not set: GitHub limit is 60 requests/hour");

  const rows: string[] = [];
  const verified: unknown[] = [];
  const rejected: string[] = [];
  const weak: string[] = []; // admitted on the ATS plus only ONE dev-tool signal: review by hand

  for (const c of seed.companies) {
    const [gh, docs, ats] = await Promise.all([
      checkGithub(c.github_org),
      checkDocs(c.docs_url),
      detectAts(c.ats_slug, c.ats),
    ]);
    const identity = await checkIdentity(c, ats.ats);
    const passed = [gh.ok, docs.ok, ats.ats !== null, identity.ok].filter(Boolean).length;
    // Admission rule: live ATS board (mandatory) AND at least one dev-tool signal (GitHub org or docs site).
    const signals = [gh.ok, docs.ok].filter(Boolean).length;
    // Layer 1d: the board must belong to this company (identity), not just exist.
    const admitted = ats.ats !== null && signals >= 1 && identity.ok;
    const verdict = admitted ? "PASS" : ats.ats === null ? "NO-ATS" : !identity.ok ? "WRONG-BOARD" : "NO-SIGNAL";
    if (admitted && signals === 1) weak.push(c.name);
    const mark = (b: boolean) => (b ? "✅" : "❌");
    rows.push(
      `| ${c.name} | ${mark(gh.ok)} ${gh.note} | ${mark(docs.ok)} ${docs.note} | ${mark(ats.ats !== null)} ${ats.ats ?? "none"} (${ats.note}) | ${mark(identity.ok)} ${identity.note} | ${verdict} |`,
    );
    if (admitted) {
      verified.push({
        ...c,
        ats: ats.ats,
        live_jobs_total: ats.jobs,
        github_stars: "stars" in gh ? gh.stars : null,
        checks_passed: passed,
        verified_at: new Date().toISOString(),
      });
    } else {
      rejected.push(c.name);
    }
    console.log(`${verdict.padEnd(6)} ${c.name} (${passed}/4)`);
    await sleep(DELAY_MS);
  }

  writeFileSync(
    "data/companies.verified.json",
    JSON.stringify({ generated_at: new Date().toISOString(), companies: verified }, null, 2) + "\n",
  );
  writeFileSync(
    "data/verify-report.md",
    [
      "# Source verification report",
      "",
      `Generated ${new Date().toISOString()}. Rule: a live ATS board that belongs to the company (identity, mandatory) AND at least one dev-tool signal (GitHub org or docs site).`,
      `**${verified.length} of ${seed.companies.length} admitted.**`,
      "",
      "| Company | GitHub org | Docs site | ATS board | Board identity | Verdict |",
      "|---|---|---|---|---|---|",
      ...rows,
      "",
      weak.length ? `Admitted with only one dev-tool signal (review): ${weak.join(", ")}` : "Every admitted company has both dev-tool signals.",
      "",
      rejected.length ? `Not admitted: ${rejected.join(", ")}` : "All admitted.",
      "",
    ].join("\n"),
  );
  console.log(weak.length ? `\nOne signal only: ${weak.join(", ")}` : "\nAll admitted have both signals.");
  console.log(`\n${verified.length}/${seed.companies.length} admitted. See data/verify-report.md`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
