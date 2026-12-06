"use server";

import { z } from "zod";
import { isStage, type Stage } from "@/lib/application-status";
import { allow } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { loose } from "@/lib/supabase/loose";

export type MeResult = { ok: boolean; limited?: boolean; error?: string };
const FAIL: MeResult = { ok: false, error: "That didn't work. Please try again." };
const id = z.string().uuid();

async function me() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  return uid ? { supabase, uid } : null;
}
/** Candidates share one budget for save / stage / withdraw: 60 changes an hour. */
const within = (uid: string) => allow("my-applications", 60, 1, uid);

/** Save a job. Never downgrades a job you are already tracking (applied, interviewing...). */
export async function saveJob(jobId: string): Promise<MeResult> {
  if (!id.safeParse(jobId).success) return FAIL;
  const u = await me();
  if (!u) return { ok: false, error: "Sign in to save jobs." };
  if (!(await within(u.uid))) return { ok: false, limited: true };
  const { error } = await u.supabase.from("saved_jobs").upsert({ user_id: u.uid, job_id: jobId, stage: "saved" }, { onConflict: "user_id,job_id", ignoreDuplicates: true });
  return error ? FAIL : { ok: true };
}

/** Remove a save. Only plain saves can be removed this way; a job you applied to stays tracked. */
export async function unsaveJob(jobId: string): Promise<MeResult> {
  if (!id.safeParse(jobId).success) return FAIL;
  const u = await me();
  if (!u) return FAIL;
  if (!(await within(u.uid))) return { ok: false, limited: true };
  const { error } = await u.supabase.from("saved_jobs").delete().eq("user_id", u.uid).eq("job_id", jobId).eq("stage", "saved");
  return error ? FAIL : { ok: true };
}

export async function setStage(jobId: string, stage: Stage): Promise<MeResult> {
  if (!id.safeParse(jobId).success || !isStage(stage)) return FAIL;
  const u = await me();
  if (!u) return FAIL;
  if (!(await within(u.uid))) return { ok: false, limited: true };
  const { data, error } = await u.supabase.from("saved_jobs").update({ stage, updated_at: new Date().toISOString() }).eq("user_id", u.uid).eq("job_id", jobId).select("job_id");
  return error || !data?.length ? FAIL : { ok: true };
}

/** Stop tracking a job (applied elsewhere by mistake, changed your mind). */
export async function removeTracked(jobId: string): Promise<MeResult> {
  if (!id.safeParse(jobId).success) return FAIL;
  const u = await me();
  if (!u) return FAIL;
  if (!(await within(u.uid))) return { ok: false, limited: true };
  const { error } = await u.supabase.from("saved_jobs").delete().eq("user_id", u.uid).eq("job_id", jobId);
  return error ? FAIL : { ok: true };
}

/** Withdraw an in-app application. The database only lets the applicant do this. */
export async function withdrawApplication(appId: string): Promise<MeResult> {
  if (!id.safeParse(appId).success) return FAIL;
  const u = await me();
  if (!u) return FAIL;
  if (!(await within(u.uid))) return { ok: false, limited: true };
  const { error } = await loose(u.supabase).rpc("set_application_status", { p_app: appId, p_status: "withdrawn" });
  return error ? FAIL : { ok: true };
}
