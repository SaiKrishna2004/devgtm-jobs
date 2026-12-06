import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loose } from "@/lib/supabase/loose";

/**
 * Server-side gate for every admin page and action: signed out -> login, signed in but not an admin -> home.
 * This is a convenience for the UI. The real guard is the database: every admin_* function re-checks is_admin().
 */
export async function requireAdmin() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect("/login?next=/admin");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", uid).maybeSingle();
  if (me?.role !== "admin") redirect("/");
  return { supabase, db: loose(supabase), uid };
}
