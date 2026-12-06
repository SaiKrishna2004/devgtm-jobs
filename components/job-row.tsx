import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { FAMILY_LABELS, NEW_WINDOW_MS, WORKPLACE_LABELS, ago, formatSalary, hasSalary, slugify } from "@/lib/format";
import { shownDate, type Card } from "@/lib/jobs";

export function jobPath(c: { id: string; title: string }) {
  return `/jobs/${c.id}-${slugify(c.title)}`;
}

function locationText(c: Card): string {
  if (c.locations.length <= 1) return c.locations[0] ?? "";
  return `${c.locations[0]} +${c.locations.length - 1} more`;
}

export function JobRow({ card, now }: { card: Card; now: number }) {
  // "New" only from the ATS publish date, so the initial backfill is never "new".
  const isNew = !!card.posted_at && now - new Date(card.posted_at).getTime() < NEW_WINDOW_MS;
  const meta = [card.company.name, locationText(card)].filter(Boolean);
  return (
    <li>
      <Link
        href={jobPath(card)}
        className="group flex min-h-16 items-center gap-3 rounded-lg px-3 py-3 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:gap-4"
      >
        <CompanyLogo name={card.company.name} domain={card.company.domain} logoUrl={card.company.logo_url} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {isNew && <span className="size-1.5 shrink-0 rounded-full bg-brand" title="New in the last 48 hours" aria-label="New" />}
            <h3 className="truncate text-[15px] font-medium leading-snug group-hover:text-brand">{card.title}</h3>
            {card.is_founding && <span className="hidden shrink-0 rounded border border-brand/40 px-1.5 text-[11px] font-medium text-brand sm:inline">Founding</span>}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
            <span className="truncate">{meta.join(" · ")}</span>
            {card.workplace !== "unknown" && (
              <span className="rounded bg-muted px-1.5 text-[11px]">{WORKPLACE_LABELS[card.workplace]}</span>
            )}
            <span className="rounded bg-muted px-1.5 text-[11px]">{FAMILY_LABELS[card.role_family]}</span>
            {card.is_founding && <span className="rounded border border-brand/40 px-1.5 text-[11px] font-medium text-brand sm:hidden">Founding</span>}
            {card.visa_sponsorship === true && <span className="rounded bg-muted px-1.5 text-[11px]">Visa sponsorship</span>}
            {card.visa_sponsorship === false && <span className="rounded bg-muted px-1.5 text-[11px]">No visa sponsorship</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {hasSalary(card) && <p className="font-mono text-[13px]">{formatSalary(card)}</p>}
          <p className="font-mono text-xs text-muted-foreground">Posted {ago(shownDate(card))}</p>
        </div>
      </Link>
    </li>
  );
}
