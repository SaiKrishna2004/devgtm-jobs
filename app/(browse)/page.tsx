import Link from "next/link";
import { Suspense } from "react";
import { FilterPanel } from "@/components/filter-panel";
import { JobRow } from "@/components/job-row";
import { MobileFilters } from "@/components/mobile-filters";
import { ReoInline } from "@/components/reo-inline";
import { SearchBox } from "@/components/search-box";
import { FAMILY_LABELS, REGION_LABELS } from "@/lib/format";
import { getFeed, parseFilters } from "@/lib/jobs";
import { activeCount, href } from "@/lib/url";

export const metadata = { alternates: { canonical: "/" } };

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const f = parseFilters(await searchParams);
  let feed;
  try {
    feed = await getFeed(f);
  } catch {
    return (
      <main className="mx-auto max-w-[1100px] px-4 py-24 text-center sm:px-6">
        <h1 className="text-xl font-semibold">We couldn&apos;t load jobs right now</h1>
        <p className="mt-2 text-muted-foreground">Nothing is wrong on your side. Please refresh in a minute.</p>
      </main>
    );
  }
  const now = Date.now();
  const n = activeCount(f);
  const filtered = n > 0 || !!f.q;
  const emptyWhat = [f.family && FAMILY_LABELS[f.family], f.region && `in ${REGION_LABELS[f.region] ?? f.region}`].filter(Boolean).join(" ");

  let jobIndex = 0;
  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-8 sm:px-6">
      <section className="pb-3 pt-4 sm:pb-4 sm:pt-8">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          GTM jobs at dev-tool and infra companies
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Verified live, daily. <span className="font-sans tabular-nums text-foreground">{feed.total.toLocaleString("en-US")}</span> open roles{filtered ? " match" : ""}.
        </p>
      </section>

      <div className="flex gap-2">
        <div className="flex-1"><Suspense fallback={<div className="h-11 rounded-lg border" />}><SearchBox initial={f.q} /></Suspense></div>
        <MobileFilters active={n}><FilterPanel f={f} feed={feed} /></MobileFilters>
      </div>

      <div className="mt-3 grid gap-8 sm:mt-4 lg:grid-cols-[230px_1fr]">
        <aside aria-label="Filters" className="hidden lg:block">
          <FilterPanel f={f} feed={feed} />
        </aside>

        <section aria-label="Jobs" className="min-w-0">
          {f.company && feed.companyName && (
            <p className="mb-3 px-3 text-sm text-muted-foreground">
              All roles at <span className="font-medium text-foreground">{feed.companyName}</span> ·{" "}
              <Link href={href(f, { company: "" })} className="text-brand underline underline-offset-4">Show all companies</Link>
            </p>
          )}
          {feed.items.length === 0 ? (
            <div className="rounded-lg border border-dashed px-6 py-16 text-center">
              <h2 className="text-base font-medium">{emptyWhat ? `No ${emptyWhat} roles today` : "No roles match"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">Try a broader search, or clear a filter. New roles are checked every day.</p>
              <Link href="/" className="mt-4 inline-block text-sm text-brand underline underline-offset-4">Clear everything</Link>
            </div>
          ) : (
            <ul className="divide-y divide-border/60">
              {feed.items.map((it) => {
                if (it.kind === "more") {
                  return (
                    <li key={`more-${it.company.id}`}>
                      <Link
                        href={href(f, { company: it.company.slug })}
                        className="flex min-h-12 items-center px-3 py-3 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        +{it.count} more role{it.count > 1 ? "s" : ""} at {it.company.name} →
                      </Link>
                    </li>
                  );
                }
                jobIndex++;
                return (
                  <FeedRow key={it.card.id} card={it.card} now={now} inlineAfter={jobIndex === 6} />
                );
              })}
            </ul>
          )}

          {feed.pages > 1 && (
            <nav aria-label="Pagination" className="mt-8 flex items-center justify-between text-sm">
              {feed.page > 1 ? (
                <Link rel="prev" href={href(f, { page: feed.page - 1 })} className="rounded-md border px-3 py-2 hover:bg-accent">← Previous</Link>
              ) : <span />}
              <span className="font-mono text-xs text-muted-foreground">Page {feed.page} of {feed.pages}</span>
              {feed.page < feed.pages ? (
                <Link rel="next" href={href(f, { page: feed.page + 1 })} className="rounded-md border px-3 py-2 hover:bg-accent">Next →</Link>
              ) : <span />}
            </nav>
          )}
        </section>
      </div>
    </main>
  );
}

function FeedRow({ card, now, inlineAfter }: { card: Parameters<typeof JobRow>[0]["card"]; now: number; inlineAfter: boolean }) {
  return (
    <>
      <JobRow card={card} now={now} />
      {inlineAfter && <ReoInline />}
    </>
  );
}
