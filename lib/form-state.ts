export type FormState = { ok?: boolean; error?: string; message?: string; fields?: Record<string, string>; n?: number };

export const GENERIC_ERROR = "Something went wrong. Please try again in a moment.";
export const BOT_ERROR = "We couldn't verify you're human. Please retry the check and submit again.";
export const RATE_ERROR = "Too many attempts. Please wait a bit and try again.";

/** Same-site relative paths only (no open redirect). */
export function safeNext(raw: unknown, fallback = "/dashboard"): string {
  return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw.slice(0, 200) : fallback;
}
