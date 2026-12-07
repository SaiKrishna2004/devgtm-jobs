"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { createClient } from "@/lib/supabase/client";

const link = "inline-flex min-h-11 items-center whitespace-nowrap rounded px-1.5 text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5";

/**
 * Dashboard in the header; once signed in also "My applications", and for admins "Admin (n)".
 * Signed out: "Sign in". Signed in: from sm up, the links inline; below sm, one "Menu" button holding them, so four
 * items never crowd the Reo mark at 360 px. Admin status is checked in the browser so public pages stay cacheable;
 * this is display only (/admin and every admin function check again on the server and in the database).
 */
export function AccountNav() {
  const [n, setN] = useState<number | null>(null);        // admin: pending count (null = not an admin / unknown)
  const [signedIn, setSignedIn] = useState(false);
  const [known, setKnown] = useState(false);               // false until the browser has looked at the session
  useEffect(() => {
    let live = true;
    const supabase = createClient();
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      const uid = s.session?.user.id;
      if (live) setKnown(true);
      if (!uid) return;
      if (live) setSignedIn(true);
      const { data: me } = await supabase.from("profiles").select("role").eq("id", uid).maybeSingle();
      if (me?.role !== "admin") return;
      const { data } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown }> }).rpc("admin_pending_count");
      if (live) setN(typeof data === "number" ? data : 0);
    })();
    return () => { live = false; };
  }, []);

  // Same width as the real link while we look, so the header never jumps.
  if (!known) return <span aria-hidden className={`${link} invisible`}>Sign in</span>;
  if (!signedIn) return <Link href="/login" className={link}>Sign in</Link>;
  const admin = n !== null;
  return (
    <>
      <span className="hidden items-center sm:flex">
        <Link href="/dashboard" className={link}>Dashboard</Link>
        <Link href="/me/applications" className={link}>My applications</Link>
        {admin && <Link href="/admin" className={link}>Admin ({n})</Link>}
      </span>
      <span className="sm:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger className={`${link} min-w-11 justify-center gap-1.5`} aria-label={`Menu${admin && n > 0 ? `, ${n} to review` : ""}`}>
            <Menu className="size-4" aria-hidden />
            <span>Menu</span>
            {admin && n > 0 && <span className="min-w-5 rounded-full bg-brand px-1.5 text-center text-xs font-medium leading-5 tabular-nums text-brand-foreground">{n > 99 ? "99+" : n}</span>}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={4} className="min-w-44 shadow-lg">
            <DropdownMenuItem asChild className="min-h-11"><Link href="/dashboard">Dashboard</Link></DropdownMenuItem>
            <DropdownMenuItem asChild className="min-h-11"><Link href="/me/applications">My applications</Link></DropdownMenuItem>
            {admin && <DropdownMenuItem asChild className="min-h-11"><Link href="/admin">Admin ({n})</Link></DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
    </>
  );
}
