import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * The ONLY web module allowed to read SUPABASE_SERVICE_ROLE_KEY (docs/SECURITY.md §7).
 * It bypasses RLS, so call it only after Turnstile + zod + rate limit, or after an explicit ownership check.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) throw new Error("server not configured");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
