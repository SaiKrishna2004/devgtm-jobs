"use server";

import { isSuspendedError, SUSPENDED_MESSAGE } from "@/lib/suspended";
import { redirect } from "next/navigation";
import { z } from "zod";
import { filtersToJson, isSavable, jsonToFilters, MAX_SAVED_SEARCHES, nameSchema, openHref } from "@/lib/saved-searches";
import { isStage, type Stage } from "@/lib/application-status";
import { allow } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { loose } from "@/lib/supabase/loose";

export type MeResult = { ok: boolean; limited?: boolean; error?: string };
const FAIL: MeResult = { ok: false, error: "That didn't work. Please try again." };
const failFor = (e: { message?: string }): MeResult => (isSuspendedError(e) ? { ok: false, error: SUSPENDED_MESSAGE } : FAIL);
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
  return error ? failFor(error) : { ok: true };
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
  return error ? failFor(error) : !data?.length ? FAIL : { ok: true };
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

// ---------------------------------------------------------------------------
// Saved searches (migration 0015). Own rows only: the database enforces it (RLS), the checks here give friendly messages.
// ---------------------------------------------------------------------------

const withinSearches = (uid: string) => allow("my-searches", 60, 1, uid); // its own budget, so triaging jobs never blocks saving a search

/** Save the current filters and sort under a name. `params` is re-parsed with the feed's own parser, never stored raw. */
export async function saveSearch(name: string, params: unknown): Promise<MeResult> {
  const n = nameSchema.safeParse(name);
  if (!n.success) return { ok: false, error: n.error.issues[0]?.message ?? "Give it a name" };
  const f = jsonToFilters(params);
  if (!f) return FAIL;
  if (!isSavable(f)) return { ok: false, error: "Pick a filter, a search or a sort first." };
  const u = await me();
  if (!u) return { ok: false, error: "Sign in to save searches." };
  if (!(await withinSearches(u.uid))) return { ok: false, limited: true };
  const db = loose(u.supabase);
  const { count } = await db.from("saved_searches").select("id", { count: "exact", head: true }).eq("user_id", u.uid);
  if ((count ?? 0) >= MAX_SAVED_SEARCHES) return { ok: false, error: `You can keep ${MAX_SAVED_SEARCHES} searches. Delete one first.` };
  const { error } = await db.from("saved_searches").insert({ user_id: u.uid, name: n.data, params: filtersToJson(f) });
  return error ? failFor(error) : { ok: true };
}

export async function deleteSearch(searchId: string): Promise<MeResult> {
  if (!id.safeParse(searchId).success) return FAIL;
  const u = await me();
  if (!u) return FAIL;
  if (!(await withinSearches(u.uid))) return { ok: false, limited: true };
  const { error } = await loose(u.supabase).from("saved_searches").delete().eq("id", searchId).eq("user_id", u.uid);
  return error ? FAIL : { ok: true };
}

/** Open a saved search: stamp "last looked" now (so "N new" restarts from zero), then go to the feed with its filters. */
export async function openSearch(searchId: string): Promise<void> {
  const back = "/me/jobs?tab=searches";
  if (!id.safeParse(searchId).success) redirect(back);
  const u = await me();
  if (!u) redirect("/login?next=/me/jobs%3Ftab%3Dsearches");
  if (!(await withinSearches(u.uid))) redirect(back);
  const db = loose(u.supabase);
  const { data } = await db.from("saved_searches").select("params").eq("id", searchId).eq("user_id", u.uid).maybeSingle();
  const f = jsonToFilters((data as { params?: unknown } | null)?.params);
  if (!f) redirect(back);
  await db.from("saved_searches").update({ last_viewed_at: new Date().toISOString() }).eq("id", searchId).eq("user_id", u.uid);
  redirect(openHref(f));
}
