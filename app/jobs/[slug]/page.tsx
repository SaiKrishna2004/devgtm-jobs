import type { Metadata } from "next";
import { possessive } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplyForm } from "@/components/apply-form";
import { AtsApplyButton } from "@/components/ats-apply-button";
import { CompanyLogo } from "@/components/company-logo";
import { CompanySignals } from "@/components/company-signals";
import { JobRow, companyPath, jobPath } from "@/components/job-row";
import { FAMILY_LABELS, REGION_LABELS, UUID_RE, WORKPLACE_LABELS, ago, formatSalary, hasSalary, locationSummary, payParts, displayTitle } from "@/lib/format";
import { ReportJob } from "@/components/report-job";
import { SaveButton } from "@/components/save-button";
import { ShareButton } from "@/components/share-button";
import { getClosedStub, getJobDetail, getMoreAndSimilar, getRelated, type JobDetail } from "@/lib/jobs";
import { htmlToText, sanitizeJobHtml } from "@/lib/sanitize";

type Props = { params: Promise<{ slug: string }> };

const idOf = (slug: string) => (UUID_RE.test(slug) ? slug.slice(0, 36).toLowerCase() : null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = idOf((await params).slug);
  if (!id) return { title: "Job not found", robots: { index: false } };
  const job = await getJobDetail(id).catch(() => null);
  if (!job) {
    const stub = await getClosedStub(id).catch(() => null);
    return stub
      ? { title: `${stub.title} at ${stub.company_name} (closed)`, robots: { index: false, follow: true } }
      : { title: "Job not found", robots: { index: false } };
  }
  const where = job.locations[0] ?? REGION_LABELS[job.region ?? ""] ?? "";
  const pay = hasSalary(job) ? ` ${formatSalary(job)}.` : "";
  const text = htmlToText(job.description_html ?? "").replace(/\s+/g, " ").slice(0, 110);
  const shown = displayTitle(job.title);
  const description = `${shown} at ${job.company.name}${where ? `, ${where}` : ""}.${pay} ${text}`.trim().slice(0, 158);
  const url = jobPath(job);
  return {
    title: `${shown} at ${job.company.name}`,
    description,
    alternates: { canonical: url },
    openGraph: { title: `${shown} at ${job.company.name}`, description, url, type: "website" },
    twitter: { card: "summary_large_image", title: `${shown} at ${job.company.name}`, description },
  };
}

function jsonLd(job: JobDetail, base: string) {
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: displayTitle(job.title),
    description: sanitizeJobHtml(job.description_html ?? ""),
    datePosted: job.posted_at ?? job.first_seen_at,
    identifier: { "@type": "PropertyValue", name: job.company.name, value: job.id },
    hiringOrganization: {
      "@type": "Organization",
      name: job.company.name,
      sameAs: job.company.website ?? `https://${job.company.domain}`,
    },
    directApply: job.source === "direct",
  };
  if (base) ld.url = `${base}${jobPath(job)}`;
  if (job.locations.length) {
    ld.jobLocation = job.locations.map((l) => ({ "@type": "Place", address: { "@type": "PostalAddress", addressLocality: l } }));
  }
  if (job.workplace === "remote") ld.jobLocationType = "TELECOMMUTE";
  if (hasSalary(job) && job.salary_period && job.salary_basis !== "ote") { // baseSalary means base: never emit OTE there
    ld.baseSalary = {
      "@type": "MonetaryAmount",
      currency: job.salary_currency,
      value: {
        "@type": "QuantitativeValue",
        ...(job.salary_min != null ? { minValue: job.salary_min } : {}),
        ...(job.salary_max != null ? { maxValue: job.salary_max } : {}),
        unitText: job.salary_period === "year" ? "YEAR" : job.salary_period === "month" ? "MONTH" : "HOUR",
      },
    };
  }
  // validThrough intentionally omitted: we do not know when a role closes.
  return JSON.stringify(ld).replace(/</g, "\\u003c");
}

export default async function JobPage({ params }: Props) {
  const id = idOf((await params).slug);
  if (!id) notFound();

  const job = await getJobDetail(id).catch(() => null);
  if (!job) {
    const stub = await getClosedStub(id).catch(() => null);
    if (!stub) notFound();
    const related = await getRelated(stub.company_id, stub.role_family).catch(() => []);
    const now = Date.now();
    return (
      <main className="mx-auto max-w-[760px] px-4 py-14 sm:px-6">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Closed</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">This role has closed</h1>
        <p className="mt-2 text-muted-foreground">
          <span className="text-foreground">{stub.title}</span> at {stub.company_name} is no longer listed on their careers page.
        </p>
        {related.length > 0 && (
          <section className="mt-10" aria-labelledby="rel">
            <h2 id="rel" className="mb-2 text-sm font-medium">Open roles you might like</h2>
            <ul className="divide-y divide-border/60">{related.map((c) => <JobRow key={c.id} card={c} now={now} />)}</ul>
          </section>
        )}
        <Link href="/" className="mt-8 inline-block text-sm text-brand underline underline-offset-4">Browse all roles</Link>
      </main>
    );
  }

  const base = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  const html = sanitizeJobHtml(job.description_html ?? "");
  const c = job.company;
  const direct = job.source === "direct";
  const chips: string[] = [];
  if (job.workplace !== "unknown") chips.push(WORKPLACE_LABELS[job.workplace]);
  if (job.region) chips.push(REGION_LABELS[job.region]);
  if (job.years_min != null) chips.push(`${job.years_min}+ yrs`);
  if (job.visa_sponsorship === true) chips.push("Visa sponsorship");
  if (job.visa_sponsorship === false) chips.push("No visa sponsorship");
  const { more, similar } = await getMoreAndSimilar(job).catch(() => ({ more: [], similar: [] }));

  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-28 pt-6 sm:px-6 sm:pt-8 md:pb-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(job, base) }} />
      <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">← All roles</Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_300px]">
        <article className="min-w-0">
          <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
            <Link href={companyPath(c.slug)} aria-label={`${c.name}: all open roles`} className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"><CompanyLogo name={c.name} domain={c.domain} logoUrl={c.logo_url} size={48} /></Link>
            <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-0">
              <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{displayTitle(job.title)}</h1>
              <p className="mt-1 text-muted-foreground">
                <Link href={companyPath(c.slug)} className="text-foreground hover:underline">{c.name}</Link>
                <> · {locationSummary(job.locations)}</>
              </p>
            </div>
            <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto"><ShareButton title={displayTitle(job.title)} /><SaveButton jobId={job.id} title={job.title} variant="full" /></div>
          </div>

          <ul className="mt-5 flex flex-wrap gap-2 text-[13px]">
            <li className="rounded bg-muted px-2 py-0.5">{FAMILY_LABELS[job.role_family]}</li>
            {job.is_founding && <li className="rounded border border-brand/40 px-2 py-0.5 font-medium text-brand">Founding role</li>}
            {chips.map((x) => <li key={x} className="rounded bg-muted px-2 py-0.5">{x}</li>)}
            {hasSalary(job) && <li className="rounded bg-muted px-2 py-0.5 font-mono" title={payParts(job)?.tooltip ?? undefined}>{formatSalary(job)}{payParts(job)?.usd && <span className="ml-1.5 text-[11px] text-muted-foreground">{payParts(job)?.usd}</span>}</li>}
            <li className="rounded bg-muted px-2 py-0.5">Posted {ago(job.posted_at ?? job.first_seen_at)}</li>
          </ul>

          {job.apply_url && (
            <div className="mt-6 hidden md:block">
              <AtsApplyButton jobId={job.id} url={job.apply_url} company={c.name} />
              <p className="mt-2 text-xs text-muted-foreground">Opens {possessive(c.name)} own application form.</p>
            </div>
          )}
          {direct && (
            <div className="mt-6 hidden md:block">
              <ApplyAnchor />
            </div>
          )}
          <VerifiedLine at={job.last_verified_at} company={c.name} direct={direct} />

          {job.locations.length > 1 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                All {job.locations.length} locations
              </summary>
              <ul className="mt-2 columns-1 gap-6 text-muted-foreground sm:columns-2">
                {job.locations.map((l) => <li key={l} className="break-inside-avoid py-0.5">{l}</li>)}
              </ul>
            </details>
          )}

          <div className="job-desc mt-8 max-w-[68ch] text-[15px] leading-[1.7] md:text-base md:leading-7" dangerouslySetInnerHTML={{ __html: html }} />
          {direct && <ApplyForm jobId={job.id} company={c.name} />}
          <ReportJob jobId={job.id} />
        </article>

        <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
          <section aria-labelledby="co" className="rounded-lg border p-4">
            <h2 id="co" className="sr-only">About {c.name}</h2>
            <div className="flex items-center gap-3">
              <Link href={companyPath(c.slug)} aria-label={`${c.name}: all open roles`} className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"><CompanyLogo name={c.name} domain={c.domain} logoUrl={c.logo_url} /></Link>
              <div className="min-w-0">
                <p className="truncate font-medium"><Link href={companyPath(c.slug)} className="hover:underline">{c.name}</Link></p>
                {c.category && <p className="truncate text-xs text-muted-foreground">{c.category}</p>}
              </div>
            </div>
            {c.one_liner && <p className="mt-3 text-sm text-muted-foreground">{c.one_liner}</p>}
            <CompanySignals company={c} />
            <dl className="mt-3 space-y-1 text-sm">
              {c.github_org && (
                <div className="flex justify-between"><dt className="text-muted-foreground">GitHub</dt>
                  <dd><a className="hover:underline" href={`https://github.com/${c.github_org}`} target="_blank" rel="noopener noreferrer">{c.github_org}</a></dd></div>
              )}
              {c.docs_url && (
                <div className="flex justify-between"><dt className="text-muted-foreground">Docs</dt>
                  <dd><a className="hover:underline" href={c.docs_url} target="_blank" rel="noopener noreferrer">{c.docs_url.replace(/^https?:\/\//, "").split("/")[0]}</a></dd></div>
              )}
            </dl>
            <Link href={`/?company=${c.slug}`} className="mt-3 inline-block text-sm text-brand underline underline-offset-4">All roles at {c.name}</Link>
          </section>
        </aside>
      </div>

      {job.apply_url && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:hidden">
          {hasSalary(job) && <p className="font-mono text-sm">{formatSalary(job)}</p>}
          <div className="flex-1"><AtsApplyButton jobId={job.id} url={job.apply_url} company={c.name} /></div>
        </div>
      )}
      {direct && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:hidden">
          {hasSalary(job) && <p className="font-mono text-sm">{formatSalary(job)}</p>}
          <div className="flex-1"><ApplyAnchor /></div>
        </div>
      )}

      {more.length > 0 && (
        <section className="mt-14" aria-labelledby="more" data-testid="more-at-company">
          <h2 id="more" className="mb-2 text-sm font-medium">More roles at {c.name}</h2>
          <ul className="divide-y divide-border/60">{more.map((r) => <JobRow key={r.id} card={r} showSignals={false} />)}</ul>
          {(c.open_roles ?? 0) > more.length + 1 && <Link href={companyPath(c.slug)} className="mt-2 inline-flex min-h-11 items-center px-3 text-sm text-muted-foreground hover:text-foreground">See all {c.open_roles} roles at {c.name} →</Link>}
        </section>
      )}
      {similar.length > 0 && (
        <section className="mt-10" aria-labelledby="similar" data-testid="similar-roles">
          <h2 id="similar" className="mb-2 text-sm font-medium">Similar roles</h2>
          <ul className="divide-y divide-border/60">{similar.map((r) => <JobRow key={r.id} card={r} showSignals={false} />)}</ul>
        </section>
      )}
    </main>
  );
}

function ApplyAnchor() {
  return (
    <a
      href="#apply"
      className="flex h-11 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:w-auto md:max-w-sm"
    >
      Apply here
    </a>
  );
}

function VerifiedLine({ at, company, direct }: { at: string; company: string; direct: boolean }) {
  return (
    <p className="mt-4 flex items-start gap-2 text-[13px] text-muted-foreground">
      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden />
      <span>{direct ? `Posted directly on DevGTM Jobs by ${company}` : <>Verified live · checked {ago(at)} · from {possessive(company)} careers page</>}</span>
    </p>
  );
}
