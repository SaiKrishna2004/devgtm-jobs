"use server";

import { isSuspendedError, SUSPENDED_MESSAGE } from "@/lib/suspended";
import { redirect } from "next/navigation";
import { refreshJobs } from "@/lib/revalidate";
import { fieldErrors, GENERIC_ERROR, type FormState } from "@/lib/form-state";
import { UUID_RE } from "@/lib/format";
import { plainTextToHtml } from "@/lib/plaintext";
import { jobSchema } from "@/lib/post-schema";
import { isEmployerStatus } from "@/lib/application-status";
import { allow } from "@/lib/rate-limit";
import { loose } from "@/lib/supabase/loose";
import { createClient } from "@/lib/supabase/server";
import { htmlToText } from "@/lib/sanitize";

async function user() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login?next=/dashboard");
  return { supabase, uid: data.claims.sub };
}

export type StatusResult = { ok: boolean; limited?: boolean; status?: "live" | "pending" | "closed" };

/** Close, reopen and edit share one budget: 30 changes an hour per signed-in user. */
const withinBudget = (uid: string) => allow("role-change", 30, 1, uid);

export async function closeJob(id: string): Promise<StatusResult> {
  if (!UUID_RE.test(id)) return { ok: false };
  const { supabase, uid } = await user();
  if (!(await withinBudget(uid))) return { ok: false, limited: true };
  // RLS limits this to the poster's own jobs; the extra filters keep it to open direct posts.
  const { data } = await supabase
    .from("jobs")
    .update({ status: "closed", closed_at: new Date().toISOString() })
    .eq("id", id).eq("source", "direct").in("status", ["live", "pending"])
    .select("id");
  if (!data?.length) return { ok: false };
  refreshJobs();
  return { ok: true, status: "closed" };
}

/**
 * Reopen a closed role. We only ASK for 'pending'; the database trigger (0007) decides whether it goes back to
 * 'live' (it was live, the poster's email still owns the domain, no live duplicate) or stays in review.
 */
export async function reopenJob(id: string): Promise<StatusResult> {
  if (!UUID_RE.test(id)) return { ok: false };
  const { supabase, uid } = await user();
  if (!(await withinBudget(uid))) return { ok: false, limited: true };
  const { data } = await supabase
    .from("jobs")
    .update({ status: "pending" })
    .eq("id", id).eq("source", "direct").eq("status", "closed")
    .select("status");
  const status = data?.[0]?.status;
  if (status !== "live" && status !== "pending") return { ok: false };
  refreshJobs();
  return { ok: true, status };
}

export async function updateJob(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = String(fd.get("id") ?? "");
  const n = Date.now();
  if (!UUID_RE.test(id)) return { error: GENERIC_ERROR, n };
  const f = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const p = jobSchema.safeParse(f);
  if (!p.success) return { error: "Fix the highlighted fields and try again.", errors: fieldErrors(p.error), fields: f, n };
  const html = plainTextToHtml(p.data.description);
  if (htmlToText(html).length < 30) return { error: "Fix the highlighted fields and try again.", errors: { description: "The description has no readable text." }, fields: f, n };
  const { supabase, uid } = await user();
  if (!(await withinBudget(uid))) return { error: "Too many changes this hour. Please try again later.", fields: f, n };
  const d = p.data;
  const { data: before } = await supabase.from("jobs").select("status").eq("id", id).eq("source", "direct").maybeSingle();
  const { data, error } = await supabase
    .from("jobs")
    .update({
      title: d.title, role_family: d.role_family, location: d.location, workplace: d.workplace,
      salary_min: d.salary_min ?? null, salary_max: d.salary_max ?? null,
      salary_currency: d.salary_min != null || d.salary_max != null ? d.salary_currency : null,
      salary_period: d.salary_min != null || d.salary_max != null ? "year" : null,
      description_html: html,
    })
    .eq("id", id)
    .eq("source", "direct")
    .select("id, status");
  if (error || !data?.length) return { error: isSuspendedError(error) ? SUSPENDED_MESSAGE : GENERIC_ERROR, fields: f, n };
  refreshJobs();
  // The database decides whether an edited live role stays live (migration 0008); tell the user what happened.
  redirect(before?.status === "live" && data[0].status === "pending" ? "/dashboard?saved=review" : "/dashboard?saved=1");
}

/** Employer sets the status of an applicant. The database decides who may (poster of that job, or an admin). */
export async function setApplicationStatus(appId: string, status: string): Promise<{ ok: boolean; limited?: boolean }> {
  if (!UUID_RE.test(appId) || !isEmployerStatus(status)) return { ok: false };
  const { supabase, uid } = await user();
  // Own budget (a long applicant list must not use up the close/reopen/edit allowance).
  if (!(await allow("app-status", 200, 1, uid))) return { ok: false, limited: true };
  const { error } = await loose(supabase).rpc("set_application_status", { p_app: appId, p_status: status });
  return { ok: !error };
}
