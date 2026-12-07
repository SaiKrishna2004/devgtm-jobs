"use server";

import { isSuspendedError, SUSPENDED_MESSAGE } from "@/lib/suspended";
import { redirect } from "next/navigation";
import { refreshJobs } from "@/lib/revalidate";
import { extractFounding, extractRegion, extractSalary, extractVisa, extractYearsMin } from "@/lib/facts";
import { BOT_ERROR, fieldErrors, GENERIC_ERROR, RATE_ERROR, type FormState } from "@/lib/form-state";
import { parseCountries } from "@/lib/countries";
import { slugify } from "@/lib/format";
import { plainTextToHtml } from "@/lib/plaintext";
import { companySchema, domainCandidates, isFreeMailDomain, jobSchema } from "@/lib/post-schema";
import { allow } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { verifyTurnstile } from "@/lib/turnstile";
import { htmlToText } from "@/lib/sanitize";

const raw = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const FIX = "Fix the highlighted fields and try again.";

export type PostState = FormState & { preview?: string };

export async function submitJob(_prev: PostState, fd: FormData): Promise<PostState> {
  const f = raw(fd);
  const n = Date.now();
  const intent = f.intent === "publish" ? "publish" : "preview";

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  const email = String(claims?.claims?.email ?? "").toLowerCase();
  if (!uid) redirect("/login?next=/post");

  const job = jobSchema.safeParse(f);
  // New-company fields are checked at Preview too, so every required field flags itself before the user publishes.
  const co = f.company_id ? null : companySchema.safeParse(f);
  if (!job.success || (co && !co.success)) {
    return { error: FIX, errors: { ...(co && !co.success ? fieldErrors(co.error) : {}), ...(job.success ? {} : fieldErrors(job.error)) }, fields: f, n };
  }

  const html = plainTextToHtml(job.data.description);
  if (htmlToText(html).length < 30) return { error: FIX, errors: { description: "The description has no readable text." }, fields: f, n };
  if (intent === "preview") return { preview: html, fields: f, n };

  // ---- publish: Turnstile, rate limit, then writes under the user's own session (RLS + triggers) ----
  if (!(await verifyTurnstile(f["cf-turnstile-response"]))) return { error: BOT_ERROR, preview: html, fields: f, n };
  if (!(await allow("post", 20))) return { error: RATE_ERROR, preview: html, fields: f, n };

  // Resolve the company: a listed company whose domain matches the email, one this user created, or a new one.
  const emailDomain = email.split("@")[1] ?? "";
  let companyId: string | null = null;
  if (f.company_id) {
    const { data } = await supabase.from("companies").select("id, domain, created_by").eq("id", f.company_id).maybeSingle();
    const owns = data && !isFreeMailDomain(data.domain) && (data.created_by === uid || domainCandidates(emailDomain).includes(data.domain));
    if (!owns) return { error: "You can't post for that company.", preview: html, fields: f, n };
    companyId = data.id;
  } else {
    const c = companySchema.safeParse(f);
    if (!c.success) return { error: FIX, errors: fieldErrors(c.error), preview: html, fields: f, n };
    const { data, error } = await supabase
      .from("companies")
      .insert({
        slug: `${slugify(c.data.name)}-${crypto.randomUUID().slice(0, 6)}`,
        name: c.data.name,
        domain: c.data.domain,
        website: c.data.website && /^https:\/\//.test(c.data.website) ? c.data.website : `https://${c.data.domain}`,
        ats: "direct",
        devtool_verified: false,
        created_by: uid,
      })
      .select("id")
      .single();
    if (error || !data) {
      const dup = error?.code === "23505";
      return dup
        ? { error: FIX, errors: { domain: "That domain is already listed. Sign in with your company email to post for it." }, preview: html, fields: f, n }
        : { error: GENERIC_ERROR, preview: html, fields: f, n };
    }
    companyId = data.id;
  }

  const d = job.data;
  const text = htmlToText(html);
  const sal = d.salary_min != null || d.salary_max != null ? null : extractSalary(text);
  const { data: row, error } = await supabase
    .from("jobs")
    .insert({
      company_id: companyId,
      source: "direct",
      external_id: crypto.randomUUID(), // replaced by the database trigger
      title: d.title,
      role_family: d.role_family,
      location: d.location,
      workplace: d.workplace,
      salary_min: d.salary_min ?? sal?.min ?? null,
      salary_max: d.salary_max ?? sal?.max ?? null,
      salary_currency: d.salary_min != null || d.salary_max != null ? d.salary_currency : (sal?.currency ?? null),
      salary_period: d.salary_min != null || d.salary_max != null ? "year" : (sal?.period ?? null),
      description_html: html,
      region: extractRegion(d.location, text),
      countries: parseCountries(d.location),
      is_founding: extractFounding(d.title, text),
      years_min: extractYearsMin(text),
      visa_sponsorship: extractVisa(text),
      posted_at: new Date().toISOString(),
    })
    .select("id, status")
    .single();
  if (error || !row) {
    const limit = /daily posting limit/i.test(error?.message ?? "");
    return { error: limit ? "You've reached today's limit of 10 posts. Try again tomorrow." : isSuspendedError(error) ? SUSPENDED_MESSAGE : GENERIC_ERROR, preview: html, fields: f, n };
  }
  refreshJobs();
  redirect(`/dashboard?posted=${row.status === "live" ? "live" : "pending"}`);
}
