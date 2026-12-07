"use server";

import { isSuspendedError, SUSPENDED_MESSAGE } from "@/lib/suspended";
import { z } from "zod";
import { BOT_ERROR, GENERIC_ERROR, RATE_ERROR, type FormState } from "@/lib/form-state";
import { allow } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { looksLikePdf, resumePathFor } from "@/lib/profile";
import { verifyTurnstile } from "@/lib/turnstile";

const MAX_PDF = 5 * 1024 * 1024;

const applySchema = z.object({
  job_id: z.string().uuid(),
  name: z.string().trim().min(1, "Enter your name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  linkedin_url: z
    .string()
    .trim()
    .max(300)
    .regex(/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|pub)\/[\w%.\-/]+\/?$/i, "Use your LinkedIn profile link (https://linkedin.com/in/…)")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  note: z.string().trim().max(2000, "Keep the note under 2000 characters").optional().or(z.literal("").transform(() => undefined)),
});

export async function applyToJob(_prev: FormState, fd: FormData): Promise<FormState> {
  const n = Date.now();
  const f = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const fail = (error: string): FormState => ({ error, fields: f, n });

  if (!(await verifyTurnstile(f["cf-turnstile-response"]))) return fail(BOT_ERROR);
  const p = applySchema.safeParse(f);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form");

  const file = fd.get("resume");
  let bytes: Uint8Array;
  if (f.use_default_resume === "1" && !(file instanceof File && file.size > 0)) {
    // "Use my saved resume": read it with THIS user's own session from THEIR own folder (the path is never taken from the request).
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getClaims();
    const uid = auth?.claims?.sub;
    if (!uid) return fail("Sign in to use your saved resume, or attach a PDF.");
    const dl = await supabase.storage.from("profile-resumes").download(resumePathFor(uid));
    if (dl.error || !dl.data) return fail("We couldn't load your saved resume. Attach a PDF instead.");
    if (dl.data.size > MAX_PDF) return fail("The resume must be under 5 MB.");
    bytes = new Uint8Array(await dl.data.arrayBuffer());
  } else {
    if (!(file instanceof File) || file.size === 0) return fail("Attach your resume as a PDF.");
    if (file.size > MAX_PDF) return fail("The resume must be under 5 MB.");
    bytes = new Uint8Array(await file.arrayBuffer());
  }
  // Trust the file's bytes, not its name or declared type.
  if (!looksLikePdf(bytes)) return fail("That file isn't a PDF.");

  if (!(await allow("apply", 5))) return fail(RATE_ERROR);

  const admin = createAdminClient();
  const { data: job } = await admin.from("jobs").select("id").eq("id", p.data.job_id).eq("status", "live").eq("source", "direct").maybeSingle();
  if (!job) return fail("This role is no longer accepting applications.");

  // Cheap duplicate check before storing a file (the unique index is still the real guard).
  const { data: dup } = await admin.from("applications").select("id").eq("job_id", job.id).ilike("email", p.data.email).maybeSingle();
  if (dup) return fail("You've already applied to this role with that email.");

  const path = `${job.id}/${crypto.randomUUID()}.pdf`;
  const up = await admin.storage.from("resumes").upload(path, bytes, { contentType: "application/pdf", upsert: false });
  if (up.error) return fail(GENERIC_ERROR);

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const { error } = await admin.from("applications").insert({
    job_id: job.id,
    applicant_user_id: auth?.claims?.sub ?? null,
    name: p.data.name,
    email: p.data.email,
    linkedin_url: p.data.linkedin_url ?? null,
    note: p.data.note ?? null,
    resume_path: path,
  });
  if (error) {
    await admin.storage.from("resumes").remove([path]);
    return fail(error.code === "23505" ? "You've already applied to this role with that email." : isSuspendedError(error) ? SUSPENDED_MESSAGE : GENERIC_ERROR);
  }
  return { ok: true, message: "Application sent. The hiring team will see it in their dashboard.", n };
}

/** Outbound ATS click (growth metric). Rate limited; no .select() so nothing is read back. */
export async function logApplyClick(jobId: string): Promise<void> {
  if (!z.string().uuid().safeParse(jobId).success) return;
  if (!(await allow("click", 60))) return;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  await createAdminClient().from("apply_clicks").insert({ job_id: jobId, user_id: auth?.claims?.sub ?? null });
}

/** "Did you apply?" -> Yes. Signed-in users get the job moved to Applied; others are told how to track it. */
export async function markApplied(jobId: string): Promise<{ saved: boolean }> {
  if (!z.string().uuid().safeParse(jobId).success) return { saved: false };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const uid = auth?.claims?.sub;
  if (!uid) return { saved: false };
  // Move saved -> applied; never pull back a job the candidate already moved further (interviewing, offer...).
  const { data: cur } = await supabase.from("saved_jobs").select("stage").eq("user_id", uid).eq("job_id", jobId).maybeSingle();
  if (cur && cur.stage !== "saved") return { saved: true };
  const { error } = await supabase
    .from("saved_jobs")
    .upsert({ user_id: uid, job_id: jobId, stage: "applied", updated_at: new Date().toISOString() }, { onConflict: "user_id,job_id" });
  return { saved: !error };
}

const reportSchema = z.object({
  job_id: z.string().uuid(),
  reason: z.enum(["closed", "not_gtm", "not_devtool", "wrong_info", "spam"], { message: "Choose a reason" }),
  note: z.string().trim().max(500, "Keep the note under 500 characters").optional().or(z.literal("").transform(() => undefined)),
});

/** "Report this job". Public write: Turnstile, zod, per-IP rate limit, then the server-only client (CLAUDE.md rule 2). */
export async function reportJob(_prev: FormState, fd: FormData): Promise<FormState> {
  const n = Date.now();
  const f = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  if (!(await verifyTurnstile(f["cf-turnstile-response"]))) return { error: BOT_ERROR, fields: f, n };
  const p = reportSchema.safeParse(f);
  if (!p.success) {
    const k = String(p.error.issues[0]?.path[0] ?? "reason");
    return { error: p.error.issues[0]?.message ?? "Check the form", errors: { [k]: p.error.issues[0]?.message ?? "Check the form" }, fields: f, n };
  }
  if (!(await allow("report", 5))) return { error: RATE_ERROR, fields: f, n };
  const admin = createAdminClient();
  const { data: job } = await admin.from("jobs").select("id").eq("id", p.data.job_id).maybeSingle();
  if (!job) return { error: GENERIC_ERROR, fields: f, n };
  const { error } = await admin.from("job_reports").insert({ job_id: job.id, reason: p.data.reason, note: p.data.note ?? null });
  if (error) return { error: GENERIC_ERROR, fields: f, n };
  return { ok: true, message: "Thank you. We check every report.", n };
}
