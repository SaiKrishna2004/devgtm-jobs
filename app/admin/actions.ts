"use server";

import { z } from "zod";
import { refreshJobs } from "@/lib/revalidate";
import { composeReason } from "@/lib/admin-review";
import { requireAdmin } from "./gate";

export type AdminResult = { ok: boolean; error?: string };
const FAIL: AdminResult = { ok: false, error: "That didn't work. Refresh the page and try again." };
const id = z.string().uuid();

// Each action: gate (redirects non-admins) -> one database function that checks is_admin() again and writes the audit row.
// Database messages are never shown; the two known "already handled" cases get fixed text.
// Only these known refusals are explained, in fixed text. Anything else is the generic message.
const KNOWN: [RegExp, string][] = [
  [/not waiting for review|already resolved/i, "Someone already handled this one."],
  [/own role|cannot suspend yourself/i, "You can't do that to your own account."],
  [/last admin/i, "There must always be at least one admin."],
  [/remove admin first/i, "Remove their admin role first."],
  [/unsuspend this user first/i, "Unsuspend this user first."],
  [/not open|not closed/i, "That role's status has already changed. Refresh the page."],
  [/block an admin/i, "That would block an admin."],
  [/free-mail provider|free-mail domains/i, "Block individual addresses on free-mail domains, not the whole provider."],
  [/not a valid (domain|email)/i, "Enter an email address (a@b.com) or a domain (b.com)."],
  [/another reason/i, "That address is already on the suppression list (it unsubscribed or bounced)."],
];
function result(error: { message: string } | null): AdminResult {
  if (!error) return { ok: true };
  const hit = KNOWN.find(([re]) => re.test(error.message));
  return hit ? { ok: false, error: hit[1] } : FAIL;
}

export async function approveJob(jobId: string): Promise<AdminResult> {
  if (!id.safeParse(jobId).success) return FAIL;
  const { db } = await requireAdmin();
  const { error } = await db.rpc("admin_approve_job", { p_job: jobId });
  if (!error) refreshJobs();
  return result(error);
}

const REASON_ERROR = "Pick a reason or write one (300 characters at most).";

export async function rejectJob(jobId: string, canned: string | null, text: string): Promise<AdminResult> {
  if (!id.safeParse(jobId).success) return FAIL;
  const reason = composeReason(canned, text);
  if (!reason) return { ok: false, error: REASON_ERROR };
  const { db } = await requireAdmin();
  const { error } = await db.rpc("admin_reject_job", { p_job: jobId, p_reason: reason });
  if (!error) refreshJobs();
  return result(error);
}

/** Approve or reject up to 50 roles at once. One that someone else already handled is skipped, not an error. */
export async function bulkReview(jobIds: string[], action: "approve" | "reject", canned: string | null, text: string): Promise<AdminResult & { done?: number; skipped?: number; failed?: number }> {
  const ids = z.array(id).min(1).max(50).safeParse(jobIds);
  if (!ids.success || (action !== "approve" && action !== "reject")) return FAIL;
  const reason = action === "reject" ? composeReason(canned, text) : null;
  if (action === "reject" && !reason) return { ok: false, error: REASON_ERROR };
  const { db } = await requireAdmin();
  const { data, error } = await db.rpc("admin_review_bulk", { p_jobs: ids.data, p_action: action, p_reason: reason });
  if (error) return result(error);
  refreshJobs();
  const r = (data ?? {}) as { done?: number; skipped?: number; failed?: number };
  return { ok: true, done: r.done ?? 0, skipped: r.skipped ?? 0, failed: r.failed ?? 0 };
}

const reasonText = z.string().trim().min(1, "Add a reason").max(300, "300 characters at most");

export async function closeJobAsAdmin(jobId: string, reason: string): Promise<AdminResult> {
  const r = reasonText.safeParse(reason);
  if (!id.safeParse(jobId).success) return FAIL;
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const { db } = await requireAdmin();
  const { error } = await db.rpc("admin_close_job", { p_job: jobId, p_reason: r.data });
  if (!error) refreshJobs();
  return result(error);
}

export async function reopenJobAsAdmin(jobId: string, reason: string): Promise<AdminResult> {
  const r = reasonText.safeParse(reason);
  if (!id.safeParse(jobId).success) return FAIL;
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const { db } = await requireAdmin();
  const { error } = await db.rpc("admin_reopen_job", { p_job: jobId, p_reason: r.data });
  if (!error) refreshJobs();
  return result(error);
}

export async function setAdminRole(userId: string, make: boolean): Promise<AdminResult> {
  if (!id.safeParse(userId).success) return FAIL;
  const { db, uid } = await requireAdmin();
  if (userId === uid) return { ok: false, error: "You can't do that to your own account." };
  const { error } = await db.rpc("admin_set_admin", { p_user: userId, p_make: !!make });
  return result(error);
}

export async function suspendUser(userId: string, reason: string): Promise<AdminResult> {
  const r = reasonText.safeParse(reason);
  if (!id.safeParse(userId).success) return FAIL;
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const { db } = await requireAdmin();
  return result((await db.rpc("admin_suspend_user", { p_user: userId, p_reason: r.data })).error);
}

export async function unsuspendUser(userId: string, reason: string): Promise<AdminResult> {
  const r = reasonText.safeParse(reason);
  if (!id.safeParse(userId).success) return FAIL;
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const { db } = await requireAdmin();
  return result((await db.rpc("admin_unsuspend_user", { p_user: userId, p_reason: r.data })).error);
}

const blockValue = z.string().trim().toLowerCase().min(3, "Enter an email address or a domain").max(200, "That is too long");
export async function blockEmail(value: string, note: string): Promise<AdminResult> {
  const v = blockValue.safeParse(value);
  const n = z.string().trim().max(300, "The note is 300 characters at most").safeParse(note ?? "");
  if (!v.success) return { ok: false, error: v.error.issues[0].message };
  if (!n.success) return { ok: false, error: n.error.issues[0].message };
  const { db } = await requireAdmin();
  return result((await db.rpc("admin_block", { p_value: v.data, p_note: n.data || null })).error);
}

export async function unblockEmail(value: string): Promise<AdminResult> {
  const v = blockValue.safeParse(value);
  if (!v.success) return FAIL;
  const { db } = await requireAdmin();
  return result((await db.rpc("admin_unblock", { p_value: v.data })).error);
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
