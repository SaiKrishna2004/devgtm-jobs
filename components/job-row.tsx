import Link from "next/link";
import { SaveButton } from "@/components/save-button";
import { CompanyLogo } from "@/components/company-logo";
import { CompanySignals } from "@/components/company-signals";
import { FAMILY_LABELS, locationSummary, WORKPLACE_LABELS, ago, displayTitle, hasSalary, payParts, slugify } from "@/lib/format";
import { shownDate, type Card } from "@/lib/jobs";

const NEW_DOT_MS = 24 * 3600 * 1000;   // the dot means "posted in the last 24 hours"; on most cards it would mean nothing

export function jobPath(c: { id: string; title: string }) {
  return `/jobs/${c.id}-${slugify(c.title)}`;
}

export function JobRow({ card, now, showSignals = true }: { card: Card; now: number; showSignals?: boolean }) {
  // "New" only from the ATS publish date, so the initial backfill is never "new".
  const isNew = !!card.posted_at && now - new Date(card.posted_at).getTime() < NEW_DOT_MS;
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
              {displayTitle(card.title)}
              {isNew && <span title="New in the last 24 hours" role="img" aria-label="New" className="ml-1.5 inline-block size-1.5 rounded-full bg-brand align-middle md:hidden" />}
            </h3>
            {isNew && <span title="New in the last 24 hours" role="img" aria-label="New" className="hidden size-1.5 shrink-0 rounded-full bg-brand md:block" />}
            {card.is_founding && <span className="hidden shrink-0 rounded bg-muted px-1.5 text-[11px] font-medium text-brand sm:inline">Founding</span>}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
            <span className="truncate">{meta.join(" · ")}</span>
            {card.workplace !== "unknown" && (
              <span className="rounded bg-muted px-1.5 text-[11px]">{WORKPLACE_LABELS[card.workplace]}</span>
            )}
            <span className="hidden rounded bg-muted px-1.5 text-[11px] sm:inline">{FAMILY_LABELS[card.role_family]}</span>
            {card.is_founding && <span className="rounded bg-muted px-1.5 text-[11px] font-medium text-brand sm:hidden">Founding</span>}
            {card.visa_sponsorship === true && <span className="rounded bg-muted px-1.5 text-[11px]">Visa sponsorship</span>}
            {card.visa_sponsorship === false && <span className="rounded bg-muted px-1.5 text-[11px]">No visa sponsorship</span>}
          </p>
          {showSignals && <CompanySignals company={card.company} compact />}
          <p aria-hidden className="mt-1 flex items-center gap-3 text-xs tabular-nums text-muted-foreground md:hidden">
            {hasSalary(card) && <Pay card={card} />}
            <span>Posted {ago(shownDate(card))}</span>
          </p>
        </div>
        <div className="max-md:sr-only min-w-[9rem] shrink-0 self-start pt-0.5 text-right md:block">
          {/* The pay line always takes its height, so the date sits at the same place on every row. */}
          <p className="min-h-5 text-[14px] font-semibold tabular-nums">{hasSalary(card) ? <Pay card={card} /> : null}</p>
          <p className="text-xs tabular-nums text-muted-foreground">Posted {ago(shownDate(card))}</p>
        </div>
      </Link>
      <div className="absolute right-0 top-2 md:right-1 md:top-1/2 md:-translate-y-1/2"><SaveButton jobId={card.id} title={card.title} /></div>
    </li>
  );
}

/** Native figure, exact ("€144k–€198k") + a small Base/OTE tag; the USD conversion is a separate secondary "≈ $214k" with a tooltip. */
function Pay({ card }: { card: Card }) {
  const p = payParts(card);
  if (!p) return null;
  return (
    <span className="font-semibold text-foreground">
      {p.text}
      {p.basis && <span className="ml-1 rounded bg-muted px-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{p.basis}</span>}
      {p.usd && <span title={p.tooltip ?? undefined} className="ml-1.5 text-[11px] text-muted-foreground">{p.usd}</span>}
    </span>
  );
}
