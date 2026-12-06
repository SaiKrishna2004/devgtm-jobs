import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { domainCandidates, isFreeMailDomain } from "@/lib/post-schema";
import { createClient } from "@/lib/supabase/server";
import { PostForm, type CompanyChoice } from "./post-form";

export const metadata: Metadata = { title: "Post a job", robots: { index: false } };

export default async function PostPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect("/login?next=/post");
  const email = String(data.claims.email ?? "").toLowerCase();
  const emailDomain = email.split("@")[1] ?? "";

  const [byDomain, mine] = await Promise.all([
    domainCandidates(emailDomain).length
      ? supabase.from("companies").select("id, name, domain").in("domain", domainCandidates(emailDomain))
      : Promise.resolve({ data: [] as { id: string; name: string; domain: string }[] }),
    supabase.from("companies").select("id, name, domain").eq("created_by", uid),
  ]);
  const seen = new Set<string>();
  const companies: CompanyChoice[] = [];
  for (const c of byDomain.data ?? []) if (!seen.has(c.id)) { seen.add(c.id); companies.push({ ...c, verified: true }); }
  for (const c of mine.data ?? []) if (!seen.has(c.id) && !isFreeMailDomain(c.domain)) { seen.add(c.id); companies.push({ ...c, verified: false }); }

  return (
    <main className="mx-auto max-w-[680px] px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Post a GTM role</h1>
      <p className="mt-2 text-sm text-muted-foreground">Signed in as {email}. Free. Preview before it goes out.</p>
      <div className="mt-8"><PostForm companies={companies} emailDomain={emailDomain} personalEmail={isFreeMailDomain(emailDomain)} /></div>
    </main>
  );
}
