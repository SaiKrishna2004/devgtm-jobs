import "server-only";
import { headers } from "next/headers";

// Cloudflare's published always-pass test secret. Only usable outside production, and only when no real secret is set.
const TEST_SECRET = "1x0000000000000000000000000000000AA";

function secret(): string | null {
  const real = process.env.TURNSTILE_SECRET_KEY;
  if (real) return real;
  const production = process.env.NODE_ENV === "production" || !!process.env.VERCEL_ENV;
  return production ? null : TEST_SECRET; // fail closed in production
}

/** Verifies a single-use Turnstile token with Cloudflare. Never throws; false means "do not proceed". */
export async function verifyTurnstile(token: unknown): Promise<boolean> {
  const s = secret();
  if (!s || typeof token !== "string" || token.length < 10 || token.length > 4096) return false;
  try {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
    const body = new URLSearchParams({ secret: s, response: token });
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}
