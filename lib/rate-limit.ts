import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

async function keyHash(action: string, subject?: string): Promise<string> {
  const h = await headers();
  const who = subject ? `user:${subject}` : h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const salt = process.env.RATE_LIMIT_SALT;
  if (!salt) throw new Error("server not configured");
  return createHash("sha256").update(`${salt}:${action}:${who}`).digest("hex");
}

/** true = allowed. Pass `subject` (a user id) to limit per signed-in user instead of per IP. Keys are salted hashes, raw IPs are never stored. Fails closed on any error. */
export async function allow(action: string, max: number, windowHours = 1, subject?: string): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient().rpc("check_rate_limit", {
      p_key: await keyHash(action, subject),
      p_max: max,
      p_window: `${windowHours} hours`,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}
