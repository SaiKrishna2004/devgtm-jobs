"use server";

import { redirect } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";
import { GENERIC_ERROR, type FormState } from "@/lib/form-state";
import { UUID_RE } from "@/lib/format";
import { plainTextToHtml } from "@/lib/plaintext";
import { jobSchema } from "@/lib/post-schema";
import { createClient } from "@/lib/supabase/server";
import { htmlToText } from "@/lib/sanitize";

async function user() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login?next=/dashboard");
  return { supabase, uid: data.claims.sub };
}

export async function closeJob(fd: FormData) {
  const id = String(fd.get("id") ?? "");
  if (!UUID_RE.test(id)) return;
  const { supabase } = await user();
  // RLS limits this to the poster's own jobs; the extra filters keep it to open direct posts.
  await supabase.from("jobs").update({ status: "closed", closed_at: new Date().toISOString() }).eq("id", id).eq("source", "direct").in("status", ["live", "pending"]);
  revalidateTag("jobs", "max");
  revalidatePath("/dashboard");
}

export async function updateJob(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = String(fd.get("id") ?? "");
  const n = Date.now();
  if (!UUID_RE.test(id)) return { error: GENERIC_ERROR, n };
  const f = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const p = jobSchema.safeParse(f);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the form", fields: f, n };
  const html = plainTextToHtml(p.data.description);
  if (htmlToText(html).length < 30) return { error: "The description has no readable text.", fields: f, n };
  const { supabase } = await user();
  const d = p.data;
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
    .select("id");
  if (error || !data?.length) return { error: GENERIC_ERROR, fields: f, n };
  revalidateTag("jobs", "max");
  redirect("/dashboard");
}
