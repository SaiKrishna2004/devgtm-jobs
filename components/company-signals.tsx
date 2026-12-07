import { compactCount } from "@/lib/format";
import { possessive } from "@/lib/format";
import type { Company } from "@/lib/jobs";

/**
 * Facts about a company that we can source, instead of ratings (we have no trustworthy rating source; see DECISIONS).
 * Each signal names its source in a tooltip. `compact` is the one-line version for feed cards.
 */
export function CompanySignals({ company: c, compact = false }: { company: Company; compact?: boolean }) {
  const items: { key: string; text: string; title: string }[] = [];
  if (c.github_stars != null && c.github_stars > 0) {
    items.push({
      key: "stars",
      text: `${compactCount(c.github_stars)} GitHub stars`,
      title: `${c.github_stars.toLocaleString("en-US")} stars on GitHub${c.github_org ? ` (github.com/${c.github_org})` : ""}. Source: GitHub's public API.`,
    });
  }
  if (c.open_roles) {
    items.push({
      key: "open",
      text: `${c.open_roles} open role${c.open_roles === 1 ? "" : "s"}`,
      title: `${c.open_roles} live GTM role${c.open_roles === 1 ? "" : "s"} at ${c.name}. Source: ${possessive(c.name)} own careers page, checked twice a day.`,
    });
  }
  if (c.added_30d) {
    items.push({
      key: "added",
      text: `${c.added_30d} new this month`,
      title: `${c.added_30d} role${c.added_30d === 1 ? "" : "s"} first posted in the last 30 days. Source: dates on ${possessive(c.name)} careers page.`,
    });
  }
  if (items.length === 0) return null;
  if (compact) {
    return (
      <p className="mt-0.5 flex items-center gap-x-1.5 overflow-hidden whitespace-nowrap text-xs tabular-nums text-muted-foreground" data-testid="company-signals">
        {items.map((i, n) => <span key={i.key} title={i.title} className={i.key === "added" ? "hidden md:inline" : undefined}>{n > 0 && <span aria-hidden className="mr-1.5">·</span>}{i.text}</span>)}
      </p>
    );
  }
  return (
    <ul className="mt-3 space-y-1 text-sm" data-testid="company-signals">
      {items.map((i) => (
        <li key={i.key} title={i.title} className="tabular-nums text-foreground">
          {i.text}
        </li>
      ))}
    </ul>
  );
}
