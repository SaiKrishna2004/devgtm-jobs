import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in or sign up", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const { data } = await (await createClient()).auth.getClaims();
  if (data?.claims) redirect(next);
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-14 sm:px-6">
      {/* Left edge shared with the wordmark above (like About and the feed); the form column stays narrow. */}
      <div className="max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in or sign up</h1>
        <p className="mt-2 text-sm text-muted-foreground">No password. We email you a one-time link. New here? The same link creates your account.</p>
        <div className="mt-6"><LoginForm next={next} /></div>
      </div>
    </main>
  );
}
