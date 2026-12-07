import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KNOWN_COUNTRIES } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";
import { AccountSections } from "./account-sections";

export const metadata: Metadata = { title: "Account", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect("/login?next=/account");
  const email = String(data.claims.email ?? "");
  const { data: p } = await supabase.from("profiles").select("full_name, intent, headline, country, linkedin_url, default_resume_path, role").eq("id", uid).maybeSingle();
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 sm:py-10">
      <div className="max-w-[640px]">
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your profile, your resume and your data.</p>
        <AccountSections
          email={email}
          isAdmin={p?.role === "admin"}
          hasResume={!!p?.default_resume_path}
          defaults={{ full_name: p?.full_name ?? "", intent: p?.intent ?? "", headline: p?.headline ?? "", country: p?.country ?? "", linkedin_url: p?.linkedin_url ?? "" }}
          countries={[...KNOWN_COUNTRIES].filter((c) => c !== "Anywhere").sort()}
        />
      </div>
    </main>
  );
}
