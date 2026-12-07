import Link from "next/link";
import { ReoMark } from "@/components/reo-mark";
import { AccountNav } from "@/components/account-nav";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { SuspensionNotice } from "@/components/suspension-notice";
import { ReoLink } from "@/components/reo-link";

export function SiteHeader() {
  return (
    <>
      <div className="border-b bg-brand-soft">
        {/* The brief's exact copy, compact: small text with the link inline (two short lines at 360 px, one from 640 px). */}
        <p className="mx-auto max-w-[1100px] px-4 py-1.5 text-[11px] leading-4 sm:px-6 sm:py-2 sm:text-[13px] sm:leading-5">
          Landed your next role at a top tech company? Try Reo free to sell better.{" "}
          <ReoLink campaign="header" className="relative whitespace-nowrap font-medium text-brand underline underline-offset-4 before:absolute before:inset-x-0 before:-inset-y-4 sm:before:-inset-y-3 before:content-['']">
            Try Reo free →
          </ReoLink>
        </p>
      </div>
      <header className="border-b">
        <div className="mx-auto flex h-12 sm:h-14 max-w-[1100px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-1 sm:gap-3">
            <Link href="/" className="relative z-10 inline-flex min-h-11 items-center whitespace-nowrap text-[15px] font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring">DevGTM Jobs</Link>
            <ReoLink campaign="header" className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded px-0.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" aria-label="by Reo.Dev">
              <span>by</span>
              <ReoMark height={14} />
              <span className="hidden font-medium sm:inline">Reo.Dev</span>
            </ReoLink>
          </div>
          <nav aria-label="Primary" className="flex shrink-0 items-center text-sm">
            <Link href="/post" className="inline-flex min-h-11 items-center whitespace-nowrap rounded px-1.5 text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5"><span className="sm:hidden">Post</span><span className="hidden sm:inline">Post a job</span></Link>
            <AccountNav />
            <ThemeSwitcher />
          </nav>
        </div>
      </header>
      <SuspensionNotice />
    </>
  );
}
