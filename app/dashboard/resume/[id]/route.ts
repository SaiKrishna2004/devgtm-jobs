import { NextResponse, type NextRequest } from "next/server";
import { UUID_RE } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Signed resume link: only the job's poster (RLS decides), valid 10 minutes, forced download. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notFound = () => new NextResponse("Not found", { status: 404 });
  if (!UUID_RE.test(id)) return notFound();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return new NextResponse("Sign in required", { status: 401 });

  // Read under the user's session: RLS only returns applications to jobs this user posted (or an admin).
  const { data: app } = await supabase.from("applications").select("resume_path").eq("id", id).maybeSingle();
  if (!app?.resume_path) return notFound();

  const { data, error } = await createAdminClient().storage.from("resumes").createSignedUrl(app.resume_path, 600, { download: true });
  if (error || !data?.signedUrl) return notFound();
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "no-store" } });
}
