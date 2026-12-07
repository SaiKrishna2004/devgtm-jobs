import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanyLogo } from "@/components/company-logo";
import { CompanySignals } from "@/components/company-signals";
import { JobRow } from "@/components/job-row";
import { PostedSelect, SortSelect } from "@/components/sort-select";
import { getCompany, getFeed, parseFilters } from "@/lib/jobs";
import { possessive } from "@/lib/format";
import { href } from "@/lib/url";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const load = async (slug: string) => (SLUG_RE.test(slug) ? getCompany(slug).catch(() => null) : null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await load((await params).slug);
  if (!c) return { title: "Company not found", robots: { index: false } };
  const description = `${c.one_liner ? `${c.one_liner} ` : ""}GTM roles at ${c.name}, read from ${possessive(c.name)} own careers page.`.slice(0, 158);
  const url = `/companies/${c.slug}`;
  return {
    title: `GTM jobs at ${c.name}`,
    description,
    alternates: { canonical: url },
    openGraph: { title: `GTM jobs at ${c.name}`, description, url, type: "website" },
    twitter: { card: "summary_large_image", title: `GTM jobs at ${c.name}`, description },
  };
}

export default async function CompanyPage({ params, searchParams }: Props) {
  const slug = (await params).slug;
  const c = await load(slug);
  if (!c) notFound();
  const base = `/companies/${c.slug}`;
  const f = { ...parseFilters(await searchParams), company: c.slug };
  // The page's numbers always describe the whole company, whatever sort or date the list is on.
  const [feed, all] = await Promise.all([getFeed(f).catch(() => null), getFeed(parseFilters({ company: c.slug })).catch(() => null)]);
  const live = all?.items.find((i) => i.kind === "job");
  const stats = live && live.kind === "job" ? live.card.company : c;
  const host = c.website ? c.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : c.domain;

  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">← All roles</Link>

      <header className="mt-6 flex flex-wrap items-start gap-x-4 gap-y-3">
        <CompanyLogo name={c.name} domain={c.domain} logoUrl={c.logo_url} size={64} />
        <div className="min-w-0 flex-1 basis-[calc(100%-5rem)] sm:basis-0">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{c.name}</h1>
          {c.one_liner && <p className="mt-1 max-w-[62ch] text-muted-foreground">{c.one_liner}</p>}
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <a className="underline-offset-4 hover:underline" href={c.website ?? `https://${c.domain}`} target="_blank" rel="noopener noreferrer">{host}</a>
            {c.docs_url && <a className="underline-offset-4 hover:underline" href={c.docs_url} target="_blank" rel="noopener noreferrer">Docs</a>}
            {c.github_org && <a className="underline-offset-4 hover:underline" href={`https://github.com/${c.github_org}`} target="_blank" rel="noopener noreferrer">GitHub</a>}
          </p>
          <CompanySignals company={stats} />
        </div>
      </header>

      <div className="mt-8 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto basis-full text-lg font-semibold sm:basis-auto">
          Open GTM roles <span className="font-normal text-muted-foreground tabular-nums" data-testid="company-count">({(all?.total ?? 0).toLocaleString("en-US")})</span>
        </h2>
        <div className="min-w-0 flex-1 sm:w-40 sm:flex-none"><SortSelect f={f} base={base} /></div>
        <div className="min-w-0 flex-1 sm:w-44 sm:flex-none"><PostedSelect f={f} base={base} /></div>
      </div>

      <section aria-label="Jobs" className="mt-3">
        {!feed ? (
          <p className="py-12 text-center text-muted-foreground">We couldn&apos;t load roles right now. Please refresh in a minute.</p>
        ) : feed.items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/60 px-6 py-12 text-center">
            <h3 className="text-base font-medium">{all && all.total > 0 ? "No roles in that date range" : `No open GTM roles at ${c.name} right now`}</h3>
            <p className="mt-1 text-sm text-muted-foreground">Roles are checked on {possessive(c.name)} careers page twice a day.</p>
            <Link href={all && all.total > 0 ? base : "/"} className="mt-5 inline-flex h-11 items-center rounded-lg bg-brand px-5 text-sm font-medium text-brand-foreground hover:opacity-90">
              {all && all.total > 0 ? "Show all roles" : "Browse all roles"}
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-border/60">
            {feed.items.map((it) => (it.kind === "job" ? <JobRow key={it.card.id} card={it.card} showSignals={false} /> : null))}
          </ul>
        )}
        {feed && feed.pages > 1 && (
          <nav aria-label="Pagination" className="mt-8 flex items-center justify-between text-sm">
            {feed.page > 1 ? <Link rel="prev" href={href(f, { page: feed.page - 1 }, base)} className="inline-flex min-h-11 items-center rounded-md border px-4 hover:bg-accent">← Previous</Link> : <span />}
            <span className="font-mono text-xs text-muted-foreground">Page {feed.page} of {feed.pages}</span>
            {feed.page < feed.pages ? <Link rel="next" href={href(f, { page: feed.page + 1 }, base)} className="inline-flex min-h-11 items-center rounded-md border px-4 hover:bg-accent">Next →</Link> : <span />}
          </nav>
        )}
      </section>
    </main>
  );
}
