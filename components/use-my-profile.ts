"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type MyProfile = { ready: boolean; signedIn: boolean; name: string; email: string; linkedin: string; hasResume: boolean };

/**
 * The signed-in user's own profile, read in the browser (RLS: own row) so public pages stay cacheable. Used only to prefill forms;
 * the server never trusts it (the apply action re-reads the saved resume with the user's session, from their own folder).
 */
export function useMyProfile(): MyProfile {
  const [p, setP] = useState<MyProfile>({ ready: false, signedIn: false, name: "", email: "", linkedin: "", hasResume: false });
  useEffect(() => {
    let live = true;
    const supabase = createClient();
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      const user = s.session?.user;
      if (!user) { if (live) setP((x) => ({ ...x, ready: true })); return; }
      const { data } = await supabase.from("profiles").select("full_name, linkedin_url, default_resume_path").eq("id", user.id).maybeSingle();
      if (live) setP({ ready: true, signedIn: true, name: data?.full_name ?? "", email: user.email ?? "", linkedin: data?.linkedin_url ?? "", hasResume: !!data?.default_resume_path });
    })();
    return () => { live = false; };
  }, []);
  return p;
}
