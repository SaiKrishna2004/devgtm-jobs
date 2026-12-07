import Link from "next/link";
import { SaveButton } from "@/components/save-button";
import { CompanyLogo } from "@/components/company-logo";
import { CompanySignals } from "@/components/company-signals";
import { FAMILY_LABELS, locationSummary, NEW_WINDOW_MS, WORKPLACE_LABELS, ago, formatSalary, hasSalary, slugify } from "@/lib/format";
import { approxNote } from "@/lib/feed-filters";
import { shownDate, type Card } from "@/lib/jobs";

export function jobPath(c: { id: string; title: string }) {
  return `/jobs/${c.id}-${slugify(c.title)}`;
}

export function JobRow({ card, now, showSignals = true }: { card: Card; now: number; showSignals?: boolean }) {
  // "New" only from the ATS publish date, so the initial backfill is never "new".
  const isNew = !!card.posted_at && now - new Date(card.posted_at).getTime() < NEW_WINDOW_MS;
  const meta = [card.company.name, locationSummary(card.locations)].filter(Boolean);
  return (
    <li className="relative">
      <Link
        href={jobPath(card)}
        className="group flex min-h-16 items-start gap-3 rounded-lg py-3 pl-3 pr-11 md:pr-16 md:items-center outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:gap-4"
      >
        <CompanyLogo name={card.company.name} domain={card.company.domain} logoUrl={card.company.logo_url} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2 md:items-center">
            {/* Title and meta share one left edge; the "new" dot sits after the title (inline on mobile, beside it when the title truncates). */}
            <h3 className="min-w-0 text-[15px] font-medium leading-snug group-hover:text-brand md:truncate">
              {card.title}
              {isNew && <span title="New in the last 48 hours" role="img" aria-label="New" className="ml-1.5 inline-block size-1.5 rounded-full bg-brand align-middle md:hidden" />}
            </h3>
            {isNew && <span title="New in the last 48 hours" role="img" aria-label="New" className="hidden size-1.5 shrink-0 rounded-full bg-brand md:block" />}
            {card.is_founding && <span className="hidden shrink-0 rounded border border-brand/40 px-1.5 text-[11px] font-medium text-brand sm:inline">Founding</span>}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
            <span className="truncate">{meta.join(" · ")}</span>
            {card.workplace !== "unknown" && (
              <span className="rounded bg-muted px-1.5 text-[11px]">{WORKPLACE_LABELS[card.workplace]}</span>
            )}
            <span className="hidden rounded bg-muted px-1.5 text-[11px] sm:inline">{FAMILY_LABELS[card.role_family]}</span>
            {card.is_founding && <span className="rounded border border-brand/40 px-1.5 text-[11px] font-medium text-brand sm:hidden">Founding</span>}
            {card.visa_sponsorship === true && <span className="rounded bg-muted px-1.5 text-[11px]">Visa sponsorship</span>}
            {card.visa_sponsorship === false && <span className="rounded bg-muted px-1.5 text-[11px]">No visa sponsorship</span>}
          </p>
          {showSignals && <CompanySignals company={card.company} compact />}
          <p className="mt-1 flex items-center gap-3 font-mono text-xs text-muted-foreground md:hidden">
            {hasSalary(card) && <Pay card={card} />}
            <span>Posted {ago(shownDate(card))}</span>
          </p>
        </div>
        <div className="hidden min-w-[9rem] shrink-0 self-start pt-0.5 text-right md:block">
          {/* The pay line always takes its height, so the date sits at the same place on every row. */}
          <p className="font-mono text-[13px]">{hasSalary(card) ? <Pay card={card} /> : <span aria-hidden className="text-muted-foreground/50">–</span>}</p>
          <p className="font-mono text-xs text-muted-foreground">Posted {ago(shownDate(card))}</p>
        </div>
      </Link>
      <div className="absolute right-0 top-2 md:right-1 md:top-1/2 md:-translate-y-1/2"><SaveButton jobId={card.id} title={card.title} /></div>
    </li>
  );
}

/** "≈ €250k–€275k" (converted figures are approximate) followed by a small Base/OTE label. */
function Pay({ card }: { card: Card }) {
  const label = card.salary_basis === "ote" ? "OTE" : card.salary_basis === "base" ? "base" : null;
  const text = formatSalary({ ...card, salary_basis: null });
  return (
    <span className="text-foreground" title={card.pay_converted && card.pay_usd ? approxNote(card.pay_usd) : undefined}>
      {card.pay_converted && <span aria-hidden className="mr-0.5 text-muted-foreground">≈</span>}
      {text}
      {label && <span className="ml-1 font-sans text-[10px] uppercase tracking-wide text-muted-foreground">{label}</span>}
    </span>
  );
}
