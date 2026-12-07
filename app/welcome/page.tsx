import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KNOWN_COUNTRIES } from "@/lib/countries";
import { safeNext } from "@/lib/form-state";
import { domainCandidates, isFreeMailDomain } from "@/lib/post-schema";
import { createClient } from "@/lib/supabase/server";
import { WelcomeForm } from "./welcome-form";

export const metadata: Metadata = { title: "Welcome", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next, "/");
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect(`/login?next=${encodeURIComponent(`/welcome?next=${encodeURIComponent(next)}`)}`);
  const email = String(data.claims.email ?? "").toLowerCase();
  const { data: p } = await supabase.from("profiles").select("full_name, intent, headline, country, linkedin_url, onboarded_at").eq("id", uid).maybeSingle();
  if (p?.onboarded_at) redirect(next); // already welcomed: never asks twice

  // For hirers: the company their email address belongs to (read under RLS), or the free-mail note.
  const domain = email.split("@")[1] ?? "";
  const free = isFreeMailDomain(domain);
  let company: string | null = null;
  if (!free && domainCandidates(domain).length) {
    const { data: c } = await supabase.from("companies").select("name").in("domain", domainCandidates(domain)).limit(1).maybeSingle();
    company = c?.name ?? null;
  }
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6">
      <div className="max-w-[520px]">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome to DevGTM Jobs</h1>
        <p className="mt-2 text-sm text-muted-foreground">Signed in as {email}. Your name is all we need. The rest is optional and you can change it later in your account.</p>
        <div className="mt-8">
          <WelcomeForm
            next={next} emailDomain={domain} freeMail={free} company={company}
            defaults={{ full_name: p?.full_name ?? "", intent: p?.intent ?? "", headline: p?.headline ?? "", country: p?.country ?? "", linkedin_url: p?.linkedin_url ?? "" }}
            countries={[...KNOWN_COUNTRIES].filter((c) => c !== "Anywhere").sort()}
          />
        </div>
      </div>
    </main>
  );
}
