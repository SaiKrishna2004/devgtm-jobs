import { createClient } from "@/lib/supabase/server";
import { type EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/form-state";
import { type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // Only same-site relative paths, never an open redirect (also rejects backslashes)
  const next = safeNext(searchParams.get("next"), "/");

  if (token_hash && type) {
    const supabase = await createClient();

    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash,
    });
    if (!error) {
      // First sign-in (never welcomed): ask for a name and why they are here, then carry on to where they were going.
      const uid = data.user?.id;
      if (uid) {
        const { data: p } = await supabase.from("profiles").select("onboarded_at").eq("id", uid).maybeSingle();
        if (p && !p.onboarded_at) redirect(`/welcome?next=${encodeURIComponent(next)}`);
      }
      redirect(next);
    } else {
      // redirect the user to an error page with some instructions
      redirect("/auth/error");
    }
  }

  // redirect the user to an error page with some instructions
  redirect("/auth/error");
}
