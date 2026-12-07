export type FormState = { ok?: boolean; error?: string; errors?: Record<string, string>; message?: string; fields?: Record<string, string>; n?: number };

/** First zod message per field, so each field can show its own error. */
export function fieldErrors(e: { issues: { path: PropertyKey[]; message: string }[] }): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of e.issues) {
    const k = String(i.path[0] ?? "form");
    if (!(k in out)) out[k] = i.message;
  }
  return out;
}

export const GENERIC_ERROR = "Something went wrong. Please try again in a moment.";
export const BOT_ERROR = "We couldn't verify you're human. Please retry the check and submit again.";
export const RATE_ERROR = "Too many attempts. Please wait a bit and try again.";

/** Same-site relative paths only (no open redirect). */
export function safeNext(raw: unknown, fallback = "/dashboard"): string {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return fallback;
  // No control characters, spaces or backslashes: browsers strip tabs/newlines and treat "\\" as "/", so "/\t/evil.com" would become "//evil.com".
  if (/[\u0000-\u0020\u007f\\]/.test(raw) || /%(0[0-9a-d]|1[0-9a-f]|20|7f|5c)/i.test(raw)) return fallback;
  try {
    const u = new URL(raw, "http://same.invalid");
    if (u.origin !== "http://same.invalid") return fallback;
    return (u.pathname + u.search).slice(0, 200);
  } catch { return fallback; }
}
