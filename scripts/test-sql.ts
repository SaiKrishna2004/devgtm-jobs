/**
 * Runs the whole database test suite on an in-memory Postgres (PGlite). Needs no credentials and never touches Supabase.
 *   npm run test:sql
 *
 * Order: tests/00_local_stub.sql (fakes the auth + storage schemas), every migration in supabase/migrations by number,
 * then every supabase/tests/NN_*_checks.sql by number. New files are picked up by name, so nothing here goes stale.
 *
 * Every failure channel is read: NOTICE lines AND result rows. The run FAILS (exit 1) on any "(bad)" in either, and on any SQL error.
 * (A test that prints "(bad)" in a select but is never read is not a test.)
 */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "supabase");
const BAD = /\(bad\)/;
let bad = 0;
let errors = 0;
let ok = 0;

const db = new PGlite();

// PGlite delivers NOTICEs to the handler given to exec(), not to the constructor.
const onNotice = (n: unknown) => {
  const m = String((n as { message?: string }).message ?? n);
  if (BAD.test(m)) { bad++; console.log(`  FAIL NOTICE: ${m}`); }
  else if (/^blocked ok/.test(m)) ok++;
  if (process.env.VERBOSE) console.log(`  NOTICE: ${m}`);
};

async function run(rel: string) {
  // PGlite bundles pgcrypto-compatible gen_random_uuid(); the extension statement is not needed (or available).
  const sql = readFileSync(join(ROOT, rel), "utf8").replace(/create extension if not exists pgcrypto;/gi, "");
  try {
    const results = await db.exec(sql, { onNotice });
    for (const r of results) {
      for (const row of r.rows ?? []) {
        const j = JSON.stringify(row);
        if (BAD.test(j)) { bad++; console.log(`  FAIL ROW (${rel}): ${j}`); }
        else if (/"verdict":"ok"/.test(j)) ok++;
        if (process.env.VERBOSE && /"verdict"/.test(j)) console.log(`  ${j}`);
      }
    }
  } catch (e) {
    errors++;
    console.log(`  ERROR in ${rel}: ${String((e as Error).message).slice(0, 300)}`);
  }
}

const list = (dir: string, re: RegExp) => readdirSync(join(ROOT, dir)).filter((f) => re.test(f)).sort();
const migrations = list("migrations", /^\d{4}_.*\.sql$/);
const tests = list("tests", /^\d{2}_.*_checks\.sql$/);

async function main() {
  console.log(`SQL tests: ${migrations.length} migrations, ${tests.length} test files`);
  await run("tests/00_local_stub.sql");
  for (const m of migrations) await run(`migrations/${m}`);
  for (const t of tests) { console.log(`== ${t}`); await run(`tests/${t}`); }

  console.log(`\n== SUMMARY: ${ok} checks passed, bad=${bad}, errors=${errors}`);
  if (tests.length === 0 || migrations.length === 0) { console.log("No migrations or tests found."); process.exit(1); }
  process.exit(bad || errors ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
