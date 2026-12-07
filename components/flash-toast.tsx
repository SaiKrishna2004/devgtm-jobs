"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/components/toaster";

const MESSAGES: Record<string, { title: string; description?: string }> = {
  "posted=live": { title: "Role published", description: "It is live on the board now." },
  "posted=pending": { title: "Sent to review", description: "Usually within 24 hours." },
  "saved=1": { title: "Changes saved" },
  "saved=review": { title: "Changes saved, back in review", description: "Edits to a live role are checked before they appear." },
  "account=deleted": { title: "Your account was deleted", description: "Your profile, saved data and default resume are gone." },
};

/** Shows a toast for a one-off ?posted= / ?saved= param set by a redirect, then removes it from the URL. */
export function FlashToast() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const toast = useToast();
  const handled = useRef(""); // the query string already shown; this lives in the layout, so it must not block a later, different flash

  useEffect(() => {
    for (const key of ["posted", "saved", "account"]) {
      const val = sp.get(key);
      const m = val && MESSAGES[`${key}=${val}`];
      if (m && handled.current !== sp.toString()) {
        handled.current = sp.toString();
        toast(m);
        const rest = new URLSearchParams(sp.toString());
        rest.delete(key);
        const s = rest.toString();
        router.replace(s ? `${path}?${s}` : path, { scroll: false });
        return;
      }
    }
  }, [sp, router, path, toast]);
  return null;
}
