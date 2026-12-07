"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useMyProfile } from "@/components/use-my-profile";

const KEY = "devgtm:name-nudge-dismissed";

/**
 * One line under the header for a signed-in person who has no name yet (accounts made before the welcome step existed).
 * Dismissing hides it for this browser session only; it comes back next session until the name is set. Display only.
 */
export function ProfileNudge() {
  const me = useMyProfile();
  const path = usePathname();
  const [dismissed, setDismissed] = useState(true); // true until sessionStorage has been read, so it never flashes in and out
  useEffect(() => { setDismissed(sessionStorage.getItem(KEY) === "1"); }, []);
  if (!me.ready || !me.signedIn || me.name.trim() || dismissed) return null;
  if (path.startsWith("/account") || path.startsWith("/welcome") || path.startsWith("/auth")) return null;
  return (
    <div role="note" className="border-b bg-brand-soft" data-testid="name-nudge">
      <div className="mx-auto flex max-w-[1100px] items-center gap-2 px-4 sm:px-6">
        <p className="flex-1 py-2 text-sm">
          Add your name to finish your profile.{" "}
          <Link href="/account" className="inline-flex min-h-11 items-center font-medium text-brand underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">Add name</Link>
        </p>
        <button type="button" aria-label="Dismiss" onClick={() => { sessionStorage.setItem(KEY, "1"); setDismissed(true); }}
          className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
