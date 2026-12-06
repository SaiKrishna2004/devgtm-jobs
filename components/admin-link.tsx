"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * "Admin (n)" in the header, only for admins. Checked in the browser so the public pages stay cacheable:
 * a signed-in user reads their own profile (RLS), and only an admin gets a pending count from the database.
 * This is display only; /admin and every admin function check again on the server and in the database.
 */
export function AdminLink() {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    const supabase = createClient();
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      const uid = s.session?.user.id;
      if (!uid) return;
      const { data: me } = await supabase.from("profiles").select("role").eq("id", uid).maybeSingle();
      if (me?.role !== "admin") return;
      const { data } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown }> }).rpc("admin_pending_count");
      if (live) setN(typeof data === "number" ? data : 0);
    })();
    return () => { live = false; };
  }, []);
  if (n === null) return null;
  return (
    <Link href="/admin" className="inline-flex min-h-11 items-center whitespace-nowrap rounded px-2 text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5">
      Admin ({n})
    </Link>
  );
}
