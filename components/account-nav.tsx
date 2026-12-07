"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOutHere } from "@/app/account/actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";
import { PROFILE_EVENT } from "@/components/use-my-profile";
import { initials } from "@/lib/profile";
import { createClient } from "@/lib/supabase/client";

const link = "inline-flex min-h-11 items-center whitespace-nowrap rounded px-1.5 text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5";

type Me = { name: string; email: string; intent: string | null; admin: boolean };

/**
 * Signed out: "Sign in / Sign up" (just "Sign in" on a phone). Signed in: one avatar menu, the same on every screen size, showing who you
 * are and offering Sign out in one tap: My jobs, Saved searches, Dashboard (if you hire), Account, Admin (n) (admins), Sign out.
 * Everything here is display only: it is read in the browser so public pages stay cacheable, and every page and action checks again on the server.
 */
export function AccountNav() {
  const [known, setKnown] = useState(false);               // false until the browser has looked at the session
  const [me, setMe] = useState<Me | null>(null);
  const [n, setN] = useState<number | null>(null);        // admin: pending count
  const signOutForm = useRef<HTMLFormElement>(null);
  const [tick, setTick] = useState(0);                     // bumped when the profile is edited, so the name and initials follow
  const pathname = usePathname(); // the layout persists across client-side navigation, so look again after each one (name saved on /welcome, sign out, sign in)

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
      if (!user) { if (live) { setMe(null); setKnown(true); } return; }
      const { data: p } = await supabase.from("profiles").select("role, full_name, intent").eq("id", user.id).maybeSingle();
      const admin = p?.role === "admin";
      if (live) { setMe({ name: p?.full_name ?? "", email: user.email ?? "", intent: p?.intent ?? null, admin }); setKnown(true); }
      if (!admin) return;
      const { data } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown }> }).rpc("admin_pending_count");
      if (live) setN(typeof data === "number" ? data : 0);
    })();
    return () => { live = false; };
  }, [pathname, tick]);

  // Same width as the real link while we look, so the header never jumps.
  if (!known) return <span aria-hidden className={`${link} invisible`}><span className="sm:hidden">Sign in</span><span className="hidden sm:inline">Sign in / Sign up</span></span>;
  if (!me) return <Link href="/login" className={link}><span className="sm:hidden">Sign in</span><span className="hidden sm:inline">Sign in / Sign up</span></Link>;

  const hiring = me.admin || me.intent === "hirer" || me.intent === "both";
  const pending = me.admin && n ? n : 0;
  const label = me.name || me.email;
  const firstName = me.name.trim().split(/\s+/)[0] || "Account";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="relative ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border py-1 pl-1 pr-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
          aria-label={`Account menu for ${label}${!me.name.trim() ? ", add your name" : ""}${pending ? `, ${pending} to review` : ""}`}
          data-testid="account-menu"
        >
          <span aria-hidden className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-brand-foreground">
            {initials(me.name, me.email)}
            {!me.name.trim() && pending === 0 && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-background bg-brand" />}
            {pending > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] font-medium leading-4 text-white">{pending > 99 ? "99+" : pending}</span>}
          </span>
          <span aria-hidden className="hidden max-w-[9ch] truncate text-sm font-medium text-foreground/80 sm:inline">{firstName}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6} collisionPadding={12} className="w-72 max-w-[calc(100vw-1.5rem)] shadow-lg dark:border-white/15 dark:bg-neutral-900 dark:shadow-black/60">
          {!me.name.trim() && <DropdownMenuItem asChild className="min-h-11 font-medium text-brand" data-testid="name-nudge"><Link href="/account">Add your name to finish your profile</Link></DropdownMenuItem>}
          <div className="px-2 py-2" data-testid="account-identity">
            <p className={`truncate text-sm ${me.name ? "font-medium" : "text-muted-foreground"}`}>{me.name || "Your account"}</p>
            <p className="truncate text-xs text-muted-foreground">{me.email}</p>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="min-h-11"><Link href="/me/jobs">My jobs</Link></DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11"><Link href="/me/jobs?tab=searches">Saved searches</Link></DropdownMenuItem>
          {hiring && <DropdownMenuItem asChild className="min-h-11"><Link href="/dashboard">Dashboard</Link></DropdownMenuItem>}
          <DropdownMenuItem asChild className="min-h-11"><Link href="/account">Account</Link></DropdownMenuItem>
          {me.admin && <DropdownMenuItem asChild className="min-h-11"><Link href="/admin">Admin ({n ?? 0})</Link></DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => signOutForm.current?.requestSubmit()}>Sign out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <form ref={signOutForm} action={signOutHere} className="hidden" aria-hidden />
    </>
  );
}
