"use server";

import { redirect } from "next/navigation";
import { buildExport } from "@/lib/account-export";
import { fieldErrors, GENERIC_ERROR, RATE_ERROR, safeNext, type FormState } from "@/lib/form-state";
import { confirmsDelete, looksLikePdf, MAX_RESUME_BYTES, profileSchema, resumePathFor } from "@/lib/profile";
import { allow } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { loose } from "@/lib/supabase/loose";
import { createClient } from "@/lib/supabase/server";

const PROFILE_FIELDS = ["full_name", "intent", "headline", "country", "linkedin_url"] as const;

/** The signed-in user, from the session cookie only. Nothing here ever takes a user id from the request. */
async function me() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return null;
  return { supabase, uid, email: String(data.claims.email ?? "") };
}

const fieldsOf = (fd: FormData): Record<string, string> =>
  Object.fromEntries(PROFILE_FIELDS.map((k) => [k, typeof fd.get(k) === "string" ? String(fd.get(k)).slice(0, 400) : ""]));

/** Account page: save the profile (own row, under RLS). */
export async function saveProfile(_prev: FormState, fd: FormData): Promise<FormState> {
  const n = Date.now();
  const fields = fieldsOf(fd);
  const u = await me();
  if (!u) return { error: "Your session ended. Sign in again.", fields, n };
  const p = profileSchema.safeParse(fields);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the form", errors: fieldErrors(p.error), fields, n };
  if (!(await allow("profile", 30, 1, u.uid))) return { error: RATE_ERROR, fields, n };
  const { error } = await u.supabase.from("profiles").update(p.data).eq("id", u.uid);
  if (error) return { error: GENERIC_ERROR, fields, n };
  return { ok: true, message: "Profile saved.", fields, n };
}

/** /welcome: the same fields, plus "you have been welcomed" (so it never asks again), then on to where they were going. */
export async function completeWelcome(_prev: FormState, fd: FormData): Promise<FormState> {
  const n = Date.now();
  const fields = fieldsOf(fd);
  const u = await me();
  if (!u) redirect("/login?next=/welcome");
  const p = profileSchema.safeParse(fields);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the form", errors: fieldErrors(p.error), fields, n };
  if (!(await allow("profile", 30, 1, u.uid))) return { error: RATE_ERROR, fields, n };
  const { error } = await u.supabase.from("profiles").update({ ...p.data, onboarded_at: new Date().toISOString() }).eq("id", u.uid);
  if (error) return { error: GENERIC_ERROR, fields, n };
  redirect(safeNext(fd.get("next"), p.data.intent === "hirer" ? "/post" : "/"));
}

/** Default resume: <user id>/resume.pdf in the private 'profile-resumes' bucket, written with the user's own session under storage RLS. */
export async function uploadDefaultResume(_prev: FormState, fd: FormData): Promise<FormState> {
  const n = Date.now();
  const u = await me();
  if (!u) return { error: "Your session ended. Sign in again.", n };
  const file = fd.get("resume");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PDF file.", n };
  if (file.size > MAX_RESUME_BYTES) return { error: "The resume must be under 5 MB.", n };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLikePdf(bytes)) return { error: "That file isn't a PDF.", n };
  if (!(await allow("resume", 10, 1, u.uid))) return { error: RATE_ERROR, n };
  const path = resumePathFor(u.uid);
  const up = await u.supabase.storage.from("profile-resumes").upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (up.error) return { error: GENERIC_ERROR, n };
  const { error } = await u.supabase.from("profiles").update({ default_resume_path: path }).eq("id", u.uid);
  if (error) return { error: GENERIC_ERROR, n };
  return { ok: true, message: "Resume saved.", n };
}

export async function removeDefaultResume(): Promise<FormState> {
  const n = Date.now();
  const u = await me();
  if (!u) return { error: "Your session ended. Sign in again.", n };
  if (!(await allow("resume", 10, 1, u.uid))) return { error: RATE_ERROR, n };
  const rm = await u.supabase.storage.from("profile-resumes").remove([resumePathFor(u.uid)]);
  if (rm.error) return { error: GENERIC_ERROR, n };
  const { error } = await u.supabase.from("profiles").update({ default_resume_path: null }).eq("id", u.uid);
  return error ? { error: GENERIC_ERROR, n } : { ok: true, message: "Resume removed.", n };
}

/** Sign out here (the menu item), or on every device. Both end on the home page. */
export async function signOutHere() {
  await (await createClient()).auth.signOut();
  redirect("/");
}
export async function signOutEverywhere() {
  await (await createClient()).auth.signOut({ scope: "global" });
  redirect("/");
}

export type ExportResult = { ok: true; filename: string; json: string } | { ok: false; error: string };

/** Download my data: the user's own rows only, read with THEIR session (RLS), each query also filtered to their id. */
export async function exportMyData(): Promise<ExportResult> {
  const u = await me();
  if (!u) return { ok: false, error: "Your session ended. Sign in again." };
  const live = await u.supabase.auth.getUser();
  if (live.error || live.data.user?.id !== u.uid) return { ok: false, error: "Your session ended. Sign in again." };
  if (!(await allow("export", 5, 1, u.uid))) return { ok: false, error: RATE_ERROR };
  const db = loose(u.supabase);
  const [profile, applications, savedJobs, savedSearches, postedJobs, tracked] = await Promise.all([
    db.from("profiles").select("*").eq("id", u.uid).maybeSingle(),
    db.from("applications").select("applicant_user_id, name, email, linkedin_url, note, status, created_at, job_id").eq("applicant_user_id", u.uid),
    db.from("saved_jobs").select("*").eq("user_id", u.uid),
    db.from("saved_searches").select("user_id, name, params, created_at, last_viewed_at").eq("user_id", u.uid),
    db.from("jobs").select("posted_by, title, status, location, workplace, created_at").eq("posted_by", u.uid),
    db.rpc("my_applications"),
  ]);
  if ([profile, applications, savedJobs, savedSearches, postedJobs, tracked].some((r) => r.error)) return { ok: false, error: GENERIC_ERROR };
  const out = buildExport({
    uid: u.uid, email: u.email,
    profile: profile.data, applications: applications.data, savedJobs: savedJobs.data, savedSearches: savedSearches.data,
    postedJobs: postedJobs.data, tracked: Array.isArray(tracked.data) ? tracked.data : [],
  });
  return { ok: true, filename: `devgtm-jobs-my-data-${new Date().toISOString().slice(0, 10)}.json`, json: JSON.stringify(out, null, 2) };
}

/**
 * Delete my account. High risk, so:
 *  - acts ONLY on the session's own user (no id parameter exists to forge; server actions also reject cross-site posts),
 *  - needs the typed phrase, is rate limited, and refuses admin accounts (their audit history must stay attached),
 *  - order: remove files -> write the audit row -> delete the user. If deleting fails the audit row is taken back, so the log never
 *    claims a deletion that did not happen. Removing files twice is harmless, so a retry after any failure is safe.
 * Deleting the auth user cascades to the profile, saved jobs and saved searches (the database does that). Applications already sent stay with
 * the employer until the 180-day purge, as the privacy page says; they are detached from the account (0018).
 */
export async function deleteAccount(_prev: FormState, fd: FormData): Promise<FormState> {
  const n = Date.now();
  const u = await me();
  if (!u) return { error: "Your session ended. Sign in again.", n };
  // getClaims only checks the token locally; ask the auth server that this session and user still exist before anything destructive.
  const live = await u.supabase.auth.getUser();
  if (live.error || live.data.user?.id !== u.uid) return { error: "Your session ended. Sign in again.", n };
  if (!confirmsDelete(fd.get("confirm"))) return { error: "Type “delete my account” exactly to confirm.", errors: { confirm: "Type “delete my account” exactly to confirm." }, n };
  if (!(await allow("account-delete", 3, 24, u.uid))) return { error: RATE_ERROR, n };

  const admin = createAdminClient();
  const { data: prof } = await admin.from("profiles").select("role").eq("id", u.uid).maybeSingle();
  if (prof?.role === "admin") return { error: "Admin accounts can't be deleted here.", n };

  let auditId: number | null = null;
  try {
    // 1. Audit row first, marked pending (random id and counts only; no name, no email). It only says "completed" once the user is really gone.
    const { data: audit, error: auditErr } = await loose(admin).from("account_audit").insert({
      event: "account_deleted", subject_id: u.uid, detail: { status: "pending" },
    }).select("id").single();
    if (auditErr || !audit) throw new Error("audit write failed");
    auditId = (audit as { id: number }).id;
    // 2. Close the roles they posted themselves, so nothing stays live without an owner. If this fails we stop: nothing is deleted yet.
    const { data: closed, error: closeErr } = await admin.from("jobs").update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("posted_by", u.uid).eq("source", "direct").in("status", ["live", "pending"]).select("id");
    if (closeErr) throw new Error("closing roles failed");
    // 3. Files: the default resume (and anything else under the user's own folder). The profile stops pointing at it first, so a failure later never leaves a dead link.
    const { data: files } = await admin.storage.from("profile-resumes").list(u.uid, { limit: 100 });
    const names = (files ?? []).map((f) => `${u.uid}/${f.name}`);
    if (names.length) {
      await admin.from("profiles").update({ default_resume_path: null }).eq("id", u.uid);
      const rm = await admin.storage.from("profile-resumes").remove(names);
      if (rm.error) throw new Error("resume removal failed");
    }
    // 4. The user. Cascades remove the profile, saved jobs and saved searches. Confirm it is gone before claiming it.
    const del = await admin.auth.admin.deleteUser(u.uid);
    const check = await admin.auth.admin.getUserById(u.uid);
    if (check.data?.user) throw new Error(del.error ? "user deletion failed" : "user still exists");
    await loose(admin).from("account_audit").update({ detail: { status: "completed", resumes_removed: names.length, roles_closed: closed?.length ?? 0 } }).eq("id", auditId);
  } catch (e) {
    console.error("deleteAccount failed", e instanceof Error ? e.message : "unknown");
    if (auditId !== null) await loose(admin).from("account_audit").update({ detail: { status: "failed" } }).eq("id", auditId);
    return { error: GENERIC_ERROR, n };
  }
  await u.supabase.auth.signOut().catch(() => {});
  redirect("/?account=deleted");
}
