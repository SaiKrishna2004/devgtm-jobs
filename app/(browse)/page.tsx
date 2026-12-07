import Link from "next/link";
import { Suspense } from "react";
import { ActiveChips } from "@/components/active-chips";
import { FilterControls } from "@/components/filter-controls";
import { JobRow } from "@/components/job-row";
import { MobileFilters } from "@/components/mobile-filters";
import { ReoInline } from "@/components/reo-inline";
import { SearchBox } from "@/components/search-box";
import { PostedSelect, SortSelect } from "@/components/sort-select";
import { SaveSearch } from "@/components/save-search";
import { broadeners } from "@/lib/broaden";
import { countNewSince, getFeed, getHeadlineRoles, getStats, parseFilters } from "@/lib/jobs";
import { LocalTime } from "@/components/local-time";
import { createClient } from "@/lib/supabase/server";
import { filtersToJson, isSavable, suggestName } from "@/lib/saved-searches";
import { activeCount, CLEARED, href } from "@/lib/url";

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
  // Live numbers for the hero line. Any one of them failing just drops that part; the board never fails because of it.
  const [roles, stats, newWeek, last] = await Promise.all([
    getHeadlineRoles().catch(() => null),
    getStats().catch(() => null),
    countNewSince(parseFilters({}), new Date(now - 7 * 86_400_000).toISOString()).catch(() => null),
    createClient().then((s) => s.rpc("last_ingest_at")).then((r) => (typeof r.data === "string" ? r.data : null)).catch(() => null),
  ]);

  // Empty result: which single widening would bring roles back, and how many. Exact totals from the same cached feed query; the best 3 are shown.
  const widen = feed.items.length === 0
    ? (await Promise.all(broadeners(f).map(async (b) => ({ ...b, total: await getFeed({ ...f, ...b.patch, page: 1 }).then((r) => r.total).catch(() => 0) }))))
        .filter((b) => b.total > 0).sort((a, b) => b.total - a.total).slice(0, 3)
    : [];

  let jobIndex = 0;
  const seenCompany = new Set<string>(); // company signals show on a company's first card on the page, not on every row
  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-8 sm:px-6">
      <section className="pb-3 pt-4 sm:pb-4 sm:pt-8">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          GTM jobs at dev-tool and infra companies
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground" data-testid="hero-stats">
          {roles != null && roles > 0 && stats ? (
            <>
              <span className="block sm:inline">
                <span className="font-medium tabular-nums text-foreground" data-testid="hero-roles">{roles.toLocaleString("en-US")}</span> roles · <span className="font-medium tabular-nums text-foreground">{stats.companies.toLocaleString("en-US")}</span> companies
                {newWeek != null && newWeek > 0 && <> · <span className="font-medium tabular-nums text-foreground">{newWeek.toLocaleString("en-US")}</span> new this week</>}
              </span>
              {last && <span className="block sm:inline"><span aria-hidden className="hidden sm:inline"> · </span>Refreshed <LocalTime iso={last} relative className="text-foreground" /></span>}
            </>
          ) : "Verified live, twice a day."}
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        <div className="basis-full sm:basis-0 sm:flex-1"><Suspense fallback={<div className="h-11 rounded-lg border" />}><SearchBox initial={f.q} /></Suspense></div>
        <div className="min-w-0 flex-1 sm:w-40 sm:flex-none"><SortSelect f={f} /></div>
        <div className="min-w-0 flex-1 sm:w-44 sm:flex-none"><PostedSelect f={f} /></div>
        <MobileFilters f={f} facets={feed.facets} total={feed.total} />
      </div>

      <div className="mt-3 grid gap-8 sm:mt-4 lg:grid-cols-[230px_1fr]">
        <aside aria-label="Filters" className="hidden lg:block">
          <FilterControls f={f} facets={feed.facets} idPrefix="d" showClear />
        </aside>

        <section aria-label="Jobs" className="min-w-0">
          <div className="mb-3 space-y-2">
            <p aria-live="polite" data-testid="count" className="text-sm text-muted-foreground">
              <span className="font-medium tabular-nums text-foreground">{feed.total.toLocaleString("en-US")}</span> role{feed.total === 1 ? "" : "s"}
              {feed.noPay > 0 && (
                <>
                  {" "}·{" "}
                  <Link href={href(f, { nopay: true })} scroll={false} className="underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                    +{feed.noPay.toLocaleString("en-US")} role{feed.noPay === 1 ? "" : "s"} don&apos;t list pay
                  </Link>
                </>
              )}
            </p>
            <ActiveChips f={f} companyName={feed.companyName} />
            {isSavable(f) && <SaveSearch key={JSON.stringify(filtersToJson(f))} params={filtersToJson(f)} suggested={suggestName(f)} next={href(f)} />}
          </div>
          {feed.items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border/60 px-6 py-12 text-center">
              <h2 className="text-base font-medium">{f.q && activeCount(f) === 0 ? `No roles match “${f.q}”` : "No roles match these filters"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">Try a broader search, or clear a filter. New roles are checked twice a day.</p>
              {widen.length > 0 && (
                <ul className="mt-5 flex flex-wrap justify-center gap-2" data-testid="broadeners">
                  {widen.map((b) => (
                    <li key={b.label}>
                      <Link href={href(f, b.patch)} className="inline-flex min-h-11 items-center rounded-lg border px-4 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
                        {b.label} <span className="ml-1.5 tabular-nums text-muted-foreground">({b.total.toLocaleString("en-US")})</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href={href(f, CLEARED)} className="mt-5 inline-flex h-11 items-center rounded-lg bg-brand px-5 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                Clear filters
              </Link>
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
                  <FeedRow key={it.card.id} card={it.card} now={now} inlineAfter={jobIndex === 6} showSignals={!seenCompany.has(it.card.company_id) && !!seenCompany.add(it.card.company_id)} />
                );
              })}
            </ul>
          )}

          {feed.pages > 1 && (
            <nav aria-label="Pagination" className="mt-8 flex items-center justify-between text-sm">
              {feed.page > 1 ? (
                <Link rel="prev" href={href(f, { page: feed.page - 1 })} className="inline-flex min-h-11 items-center rounded-md border px-4 hover:bg-accent">← Previous</Link>
              ) : <span />}
              <span className="font-mono text-xs text-muted-foreground">Page {feed.page} of {feed.pages}</span>
              {feed.page < feed.pages ? (
                <Link rel="next" href={href(f, { page: feed.page + 1 })} className="inline-flex min-h-11 items-center rounded-md border px-4 hover:bg-accent">Next →</Link>
              ) : <span />}
            </nav>
          )}
        </section>
      </div>
    </main>
  );
}

function FeedRow({ card, now, inlineAfter, showSignals }: { card: Parameters<typeof JobRow>[0]["card"]; now: number; inlineAfter: boolean; showSignals: boolean }) {
  return (
    <>
      <JobRow card={card} now={now} showSignals={showSignals} />
      {inlineAfter && <ReoInline />}
    </>
  );
}
