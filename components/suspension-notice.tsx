"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { loose } from "@/lib/supabase/loose";

/**
 * A suspended account sees one clear bar under the header. Display only: it is read in the browser so public pages stay cacheable,
 * and the database refuses the writes whatever this shows (migration 0025).
 */
export function SuspensionNotice() {
  const [reason, setReason] = useState<string | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    let live = true;
    (async () => {
      const supabase = createClient();
      const { data: s } = await supabase.auth.getSession();
      const uid = s.session?.user.id;
      if (!uid) { if (live) setReason(null); return; }
      const { data } = await loose(supabase).from("profiles").select("suspended_at, suspended_reason").eq("id", uid).maybeSingle();
      const row = data as { suspended_at: string | null; suspended_reason: string | null } | null;
      if (live) setReason(row?.suspended_at ? row.suspended_reason ?? "No reason was recorded." : null);
    })();
    return () => { live = false; };
  }, [pathname]);
  if (reason === null) return null;
  return (
    <div role="status" className="border-b border-destructive/30 bg-destructive/10">
      <p className="mx-auto max-w-[1100px] px-4 py-2 text-[13px] leading-5 text-foreground sm:px-6">
        <span className="font-medium text-destructive">Your account is suspended.</span> You can still browse roles, but you can&apos;t post, apply or save. Reason: {reason}
      </p>
    </div>
  );
}
