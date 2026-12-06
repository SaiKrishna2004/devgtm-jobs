"use server";

import { z } from "zod";
import { refreshJobs } from "@/lib/revalidate";
import { requireAdmin } from "./gate";

export type AdminResult = { ok: boolean; error?: string };
const FAIL: AdminResult = { ok: false, error: "That didn't work. Refresh the page and try again." };
const id = z.string().uuid();

// Each action: gate (redirects non-admins) -> one database function that checks is_admin() again and writes the audit row.
// Database messages are never shown; the two known "already handled" cases get fixed text.
function result(error: { message: string } | null): AdminResult {
  if (!error) return { ok: true };
  if (/not waiting for review|already resolved/i.test(error.message)) return { ok: false, error: "Someone already handled this one." };
  return FAIL;
}

export async function approveJob(jobId: string): Promise<AdminResult> {
  if (!id.safeParse(jobId).success) return FAIL;
  const { db } = await requireAdmin();
  const { error } = await db.rpc("admin_approve_job", { p_job: jobId });
  if (!error) refreshJobs();
  return result(error);
}

export async function rejectJob(jobId: string, reason: string): Promise<AdminResult> {
  const r = z.string().trim().min(1, "Add a reason").max(300, "300 characters at most").safeParse(reason);
  if (!id.safeParse(jobId).success) return FAIL;
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const { db } = await requireAdmin();
  const { error } = await db.rpc("admin_reject_job", { p_job: jobId, p_reason: r.data });
  if (!error) refreshJobs();
  return result(error);
}

export async function resolveReport(reportId: number, closeJob: boolean): Promise<AdminResult> {
  if (!Number.isInteger(reportId) || reportId < 1) return FAIL;
  const { db } = await requireAdmin();
  const { error } = await db.rpc("admin_resolve_report", { p_report: reportId, p_close_job: closeJob });
  if (!error && closeJob) refreshJobs();
  return result(error);
}

export async function setCompanyOptOut(companyId: string, out: boolean): Promise<AdminResult> {
  if (!id.safeParse(companyId).success) return FAIL;
  const { db } = await requireAdmin();
  const { error } = await db.rpc("admin_set_company_opt_out", { p_company: companyId, p_out: out });
  if (!error) refreshJobs();
  return result(error);
}
