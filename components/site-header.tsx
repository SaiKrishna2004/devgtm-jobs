import Link from "next/link";
import { ReoMark } from "@/components/reo-mark";
import { AdminLink } from "@/components/admin-link";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { REO_URL } from "@/lib/format";

export function SiteHeader() {
  return (
    <>
      <div className="border-b bg-brand-soft">
        <p className="mx-auto flex max-w-[1100px] flex-wrap items-center gap-x-2 px-4 py-1.5 text-xs sm:px-6 sm:py-2 sm:text-[13px]">
          <span>Landed your next role at a top tech company? Try Reo free to sell better.</span>
          <a href={REO_URL("header")} target="_blank" rel="noopener noreferrer" className="font-medium text-brand underline underline-offset-4">
            Try Reo free →
          </a>
        </p>
      </div>
      <header className="border-b">
        <div className="mx-auto flex h-12 sm:h-14 max-w-[1100px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link href="/" className="whitespace-nowrap text-[15px] font-semibold tracking-tight">DevGTM Jobs</Link>
            <a href={REO_URL("header")} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground hover:text-foreground" aria-label="by Reo.Dev">
              <span className="hidden sm:inline">by</span>
              <ReoMark height={14} />
              <span className="hidden font-medium sm:inline">Reo.Dev</span>
            </a>
          </div>
          <nav aria-label="Primary" className="flex shrink-0 items-center text-sm">
            <Link href="/post" className="inline-flex min-h-11 items-center whitespace-nowrap rounded px-2 text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5"><span className="sm:hidden">Post</span><span className="hidden sm:inline">Post a job</span></Link>
            <Link href="/dashboard" className="inline-flex min-h-11 items-center whitespace-nowrap rounded px-2 text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5">Dashboard</Link>
            <AdminLink />
            <ThemeSwitcher />
          </nav>
        </div>
      </header>
    </>
  );
}
