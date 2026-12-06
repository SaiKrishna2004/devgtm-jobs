import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { UUID_RE } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { EditForm } from "./edit-form";

export const metadata: Metadata = { title: "Edit role", robots: { index: false } };

// Stored descriptions are sanitized HTML; turn them back into the plain-text subset the form uses.
function htmlToPlain(html: string): string {
  return html
    .replace(/<h[2-4][^>]*>(.*?)<\/h[2-4]>/gi, "## $1\n\n")
    .replace(/<li[^>]*>(.*?)<\/li>/gi, "- $1\n")
    .replace(/<\/ul>|<\/ol>|<\/p>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default async function EditJob({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) redirect(`/login?next=/dashboard/jobs/${id}/edit`);
  const { data: j } = await supabase.from("jobs").select("*").eq("id", id).eq("posted_by", auth.claims.sub).eq("source", "direct").maybeSingle();
  if (!j) notFound();
  const initial = {
    title: j.title, role_family: j.role_family, workplace: j.workplace === "unknown" ? "onsite" : j.workplace, location: j.location ?? "",
    salary_min: j.salary_min?.toString() ?? "", salary_max: j.salary_max?.toString() ?? "", salary_currency: j.salary_currency ?? "",
    description: htmlToPlain(j.description_html ?? ""),
  };
  return (
    <main className="mx-auto max-w-[680px] px-4 py-10 sm:px-6">
      <Link href="/dashboard" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground">← Your roles</Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Edit role</h1>
      <div className="mt-8"><EditForm id={id} initial={initial} /></div>
    </main>
  );
}
