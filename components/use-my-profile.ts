"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Tell every component showing the profile (header menu, name nudge, apply form) that it changed, so none of them shows a stale name. */
export const PROFILE_EVENT = "devgtm:profile-updated";
export const notifyProfileChanged = () => window.dispatchEvent(new Event(PROFILE_EVENT));

export type MyProfile = { ready: boolean; signedIn: boolean; name: string; email: string; linkedin: string; hasResume: boolean };

/**
 * The signed-in user's own profile, read in the browser (RLS: own row) so public pages stay cacheable. Used only to prefill forms;
 * the server never trusts it (the apply action re-reads the saved resume with the user's session, from their own folder).
 */
export function useMyProfile(): MyProfile {
  const [p, setP] = useState<MyProfile>({ ready: false, signedIn: false, name: "", email: "", linkedin: "", hasResume: false });
  const pathname = usePathname(); // the layout survives client-side navigation, so look again after each one
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener(PROFILE_EVENT, bump);
    return () => window.removeEventListener(PROFILE_EVENT, bump);
  }, []);
  useEffect(() => {
    let live = true;
    const supabase = createClient();
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      const user = s.session?.user;
      if (!user) { if (live) setP({ ready: true, signedIn: false, name: "", email: "", linkedin: "", hasResume: false }); return; }
      const { data } = await supabase.from("profiles").select("full_name, linkedin_url, default_resume_path").eq("id", user.id).maybeSingle();
      if (live) setP({ ready: true, signedIn: true, name: data?.full_name ?? "", email: user.email ?? "", linkedin: data?.linkedin_url ?? "", hasResume: !!data?.default_resume_path });
    })();
    return () => { live = false; };
  }, [pathname, tick]);
  return p;
}
