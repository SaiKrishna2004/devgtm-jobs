"use server";

import { z } from "zod";
import { allow } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { BOT_ERROR, GENERIC_ERROR, RATE_ERROR, safeNext, type FormState } from "@/lib/form-state";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

export async function sendMagicLink(_prev: FormState, fd: FormData): Promise<FormState> {
  const parsed = schema.safeParse({ email: fd.get("email") });
  const typed = String(fd.get("email") ?? "").slice(0, 254);
  if (!parsed.success) return { error: "Enter a valid email address.", errors: { email: "Enter a valid email address, like you@company.com" }, fields: { email: typed }, n: Date.now() };

  const token = fd.get("cf-turnstile-response");
  // Supabase Auth has CAPTCHA protection on and verifies this token itself. Tokens are single-use, so we do NOT
  // call siteverify here as well.
  if (typeof token !== "string" || token.length < 10) return { error: BOT_ERROR, fields: { email: parsed.data.email }, n: Date.now() };

  if (!(await allow("login", 5))) return { error: RATE_ERROR, fields: { email: parsed.data.email }, n: Date.now() };

  // Fixed site URL, never the Host header (a forged Host must not decide where the sign-in link points).
  // Production fails closed without it; local dev falls back to localhost.
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000")).replace(/\/+$/, "");
  if (!/^https?:\/\//.test(site)) return { error: GENERIC_ERROR, fields: { email: parsed.data.email }, n: Date.now() };
  const next = safeNext(fd.get("next"));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      captchaToken: token,
      emailRedirectTo: `${site}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    const msg = /captcha/i.test(error.message) ? BOT_ERROR : /rate|seconds/i.test(error.message) ? RATE_ERROR : GENERIC_ERROR;
    return { error: msg, fields: { email: parsed.data.email }, n: Date.now() };
  }
  return { ok: true, message: "Check your inbox. The link works for 15 minutes.", fields: { email: parsed.data.email }, n: Date.now() };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
}
