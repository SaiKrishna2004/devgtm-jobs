import Link from "next/link";
import { ReoMark } from "@/components/reo-mark";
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
          <div className="flex items-center gap-3">
            <Link href="/" className="text-[15px] font-semibold tracking-tight">DevGTM Jobs</Link>
            <a href={REO_URL("header")} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
              <span>by</span>
              <ReoMark height={14} />
              <span className="font-medium">Reo.Dev</span>
            </a>
          </div>
          <nav aria-label="Primary" className="flex items-center gap-1 text-sm">
            <Link href="/post" className="rounded px-2 py-1.5 text-muted-foreground hover:text-foreground">Post a job</Link>
            <Link href="/dashboard" className="rounded px-2 py-1.5 text-muted-foreground hover:text-foreground">Dashboard</Link>
            <ThemeSwitcher />
          </nav>
        </div>
      </header>
    </>
  );
}
