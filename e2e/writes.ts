import { test } from "@playwright/test";

/**
 * Some e2e tests WRITE to the Supabase project in .env.local (a throwaway user, company and role, deleted afterwards).
 * There is only one project and it is production, so those tests refuse to run unless you opt in:
 *   npm run test:e2e:write      (sets E2E_ALLOW_WRITES=1)
 * `npm run test:e2e` stays read-only.
 */
export const WRITES_OK = process.env.E2E_ALLOW_WRITES === "1";
export const WRITES_REASON = "writes to the real Supabase project; set E2E_ALLOW_WRITES=1 (npm run test:e2e:write) to run it";

/** Call at the top of a spec file that writes. Skips every test (and its hooks) unless writes are allowed. */
export function requireWrites() {
  if (!WRITES_OK) console.warn(`[e2e] skipping a spec that ${WRITES_REASON}`);
  test.skip(!WRITES_OK, WRITES_REASON);
}
