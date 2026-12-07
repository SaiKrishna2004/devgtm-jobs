/**
 * Upserts data/companies.verified.json into public.companies (devtool_verified = true).
 * Local/CI script only: uses the service role key, never imported by the web app.
 * Never touches opted_out, so a company that asked to be removed stays removed.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";

try {
  process.loadEnvFile(resolve(process.cwd(), ".env.local"));
} catch {
  /* in CI the variables come from the environment */
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

type Verified = {
  name: string; slug: string; domain: string; website: string; category: string;
  github_org: string | null; docs_url: string | null; one_liner: string;
  ats: "ashby" | "greenhouse" | "lever" | "smartrecruiters" | "recruitee"; ats_slug: string;
  github_stars: number | null; checks_passed: number; verified_at: string;
};

async function main() {
  const { companies } = JSON.parse(readFileSync("data/companies.verified.json", "utf8")) as {
    companies: Verified[];
  };
  const supabase = createClient<Database>(url!, key!, { auth: { persistSession: false } });

  const rows = companies.map((c) => ({
    slug: c.slug,
    name: c.name,
    domain: c.domain,
    website: c.website,
    category: c.category,
    one_liner: c.one_liner.slice(0, 160),
    github_org: c.github_org,
    docs_url: c.docs_url,
    ats: c.ats,
    ats_slug: c.ats_slug,
    github_stars: c.github_stars,
    devtool_verified: true,
    verification_notes: `${c.checks_passed}/4 checks passed on ${c.verified_at.slice(0, 10)} (see data/verify-report.md)`,
  }));

  const { error } = await supabase.from("companies").upsert(rows, { onConflict: "slug" });
  if (error) {
    console.error("Upsert failed:", error.message);
    process.exit(1);
  }
  // A company that no longer passes verification must stop being listed (e.g. Axiom: the "axiom" board is Axiom Law).
  const keep = new Set(companies.map((c) => c.slug));
  const { data: all } = await supabase.from("companies").select("slug").eq("devtool_verified", true);
  const drop = (all ?? []).map((r) => r.slug).filter((s) => !keep.has(s));
  if (drop.length) {
    const { error: dErr } = await supabase
      .from("companies")
      .update({ devtool_verified: false, verification_notes: "Failed board identity check (layer 1d), see data/verify-report.md" })
      .in("slug", drop);
    if (dErr) {
      console.error("Deactivate failed:", dErr.message);
      process.exit(1);
    }
    console.log(`Deactivated ${drop.length}: ${drop.join(", ")}`);
  }
  const { count } = await supabase
    .from("companies")
    .select("*", { count: "exact", head: true })
    .eq("devtool_verified", true);
  console.log(`Upserted ${rows.length} companies. verified in DB: ${count}`);
}

main();
