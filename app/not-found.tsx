import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-20 sm:px-6 sm:py-28">
      <div className="max-w-[520px]">
        <p className="text-sm font-medium text-muted-foreground">404</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">We can&apos;t find that page</h1>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">The link may be old, or the role may have been closed. Search the board, or go back to the start.</p>
        <form action="/" role="search" className="mt-6 flex gap-2">
          <label htmlFor="nf-q" className="sr-only">Search roles</label>
          <input id="nf-q" name="q" type="search" maxLength={100} placeholder="Search roles or companies" className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <button className="inline-flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring">Search</button>
        </form>
        <p className="mt-5"><Link href="/" className="inline-flex min-h-11 items-center text-sm font-medium text-foreground underline underline-offset-4">Go to all roles</Link></p>
      </div>
    </main>
  );
}
