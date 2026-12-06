import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { allow } from "@/lib/rate-limit";

// POST only, secret in a header (never the query string, never logged). Called by the daily ingest after each run
// so changes made outside the app (ingest, migrations, SQL) show up at once instead of after the 1 h cache.
const denied = () => NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });

function sameSecret(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  // Hash both sides so the comparison is constant-time and length-independent.
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  // Rate limit first, so guessing the secret is capped per hashed IP (fails closed on any error).
  if (!(await allow("revalidate", 30))) return NextResponse.json({ ok: false }, { status: 429, headers: { "Cache-Control": "no-store" } });
  if (!sameSecret(req.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET)) return denied();

  // Route handlers cannot call updateTag (Server Actions only). `{ expire: 0 }` expires the tag immediately
  // instead of serving stale data while it refreshes (the default "max" profile).
  revalidateTag("jobs", { expire: 0 });
  revalidatePath("/");
  revalidatePath("/jobs/[slug]", "page");
  revalidatePath("/dashboard");
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
