import Link from "next/link";
import type { Feed, Filters, Option } from "@/lib/jobs";
import { href, activeCount } from "@/lib/url";
import { cn } from "@/lib/utils";

function Group({ title, f, field, options }: { title: string; f: Filters; field: "family" | "region" | "workplace" | "category"; options: Option[] }) {
  if (options.length === 0) return null;
  return (
    <section aria-labelledby={title ? `f-${field}` : undefined} aria-label={title ? undefined : "Company category"}>
      {title && <h2 id={`f-${field}`} className="mb-1.5 px-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</h2>}
      <ul>
        {options.map((o) => {
          const on = f[field] === o.value;
          return (
            <li key={o.value}>
              <Link
                href={href(f, { [field]: on ? "" : o.value })}
                aria-current={on ? "true" : undefined}
                scroll={false}
                className={cn(
                  "flex min-h-8 items-center justify-between gap-2 rounded-md px-2 py-1 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                  on && "bg-brand-soft font-medium text-brand",
                )}
              >
                <span className="truncate">{o.label}</span>
                <span className="font-mono text-xs text-muted-foreground">{o.count}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Toggle({ label, on, count, to }: { label: string; on: boolean; count: number; to: string }) {
  return (
    <Link
      href={to}
      scroll={false}
      role="checkbox"
      aria-checked={on}
      className={cn("flex min-h-8 items-center justify-between gap-2 rounded-md px-2 py-1 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring", on && "bg-brand-soft font-medium text-brand")}
    >
      <span>{label}</span>
      <span className="font-mono text-xs text-muted-foreground">{count}</span>
    </Link>
  );
}

export function FilterPanel({ f, feed }: { f: Filters; feed: Feed }) {
  const n = activeCount(f);
  return (
    <div className="space-y-6">
      {n > 0 && (
        <Link href={href({ ...f, q: f.q }, { family: "", region: "", workplace: "", category: "", company: "", founding: false, salary: false })} scroll={false} className="block px-2 text-sm text-brand underline underline-offset-4">
          Clear {n} filter{n > 1 ? "s" : ""}
        </Link>
      )}
      <section aria-label="More">
        <Toggle label="Founding roles only" on={f.founding} count={feed.facets.founding} to={href(f, { founding: !f.founding })} />
        <Toggle label="Salary disclosed only" on={f.salary} count={feed.facets.salary} to={href(f, { salary: !f.salary })} />
      </section>
      <Group title="Role" f={f} field="family" options={feed.facets.family} />
      <Group title="Territory" f={f} field="region" options={feed.facets.region} />
      <Group title="Workplace" f={f} field="workplace" options={feed.facets.workplace} />
      <details open={!!f.category} className="group">
        <summary className="mb-1.5 cursor-pointer list-none px-2 text-xs font-medium uppercase tracking-wider text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Company category <span aria-hidden className="ml-1 group-open:hidden">+</span>
        </summary>
        <Group title="" f={f} field="category" options={feed.facets.category} />
      </details>
    </div>
  );
}
