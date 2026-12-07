import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { jobPath } from "@/components/job-row";
import { LocalTime } from "@/components/local-time";
import { QueryError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
import { STAGE_LABELS, STAGE_TONE, STATUS_HINTS, STATUS_LABELS, STATUS_TONE, isAppStatus, isStage, type AppStatus, type Stage } from "@/lib/application-status";
import { queryState } from "@/lib/query-state";
import { loose } from "@/lib/supabase/loose";
import { createClient } from "@/lib/supabase/server";
import { ReoBanner } from "@/components/reo-banner";
import { countNewSince } from "@/lib/jobs";
import { describeFilters, jsonToFilters } from "@/lib/saved-searches";
import { openSearch } from "../actions";
import { DeleteSearchButton, RemoveButton, StageSelect, WithdrawButton } from "./row-actions";

export const metadata: Metadata = { title: "My applications", robots: { index: false } };
export const dynamic = "force-dynamic";

const TABS = [["in-app", "In-app"], ["tracked", "Tracked"], ["saved", "Saved"], ["searches", "Searches"]] as const;
type Tab = (typeof TABS)[number][0];

type App = { id: string; status: string; status_updated_at: string; created_at: string; job_id: string; job_title: string; job_open: boolean; company_name: string; company_slug: string };
type Search = { id: string; name: string; params: unknown; created_at: string; last_viewed_at: string };
type Saved = { job_id: string; stage: string; updated_at: string; job_title: string; job_open: boolean; company_name: string; company_slug: string };

const Empty = ({ title, hint, cta }: { title: string; hint: string; cta: string }) => (
  <div className="rounded-lg border border-dashed px-6 py-12 text-center">
    <h2 className="text-base font-medium">{title}</h2>
    <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{hint}</p>
    <Button asChild className="mt-5 h-11 md:h-9"><Link href="/">{cta}</Link></Button>
  </div>
);
const Closed = () => <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">Closed</span>;

export default async function MyApplications({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) redirect("/login?next=/me/applications");
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as Tab) : "in-app";

  const db = loose(supabase);
  const [appsRes, savedRes, searchRes] = await Promise.all([db.rpc("my_applications"), db.rpc("my_saved_jobs"), db.from("saved_searches").select("id, name, params, created_at, last_viewed_at").order("created_at", { ascending: false })]);
  const searches = queryState<Search>(searchRes as { data: Search[] | null; error: unknown });
  const searchRows = searches.kind === "rows" ? searches.rows : [];
  const apps = queryState<App>(appsRes as { data: App[] | null; error: unknown });
  const saved = queryState<Saved>(savedRes as { data: Saved[] | null; error: unknown });
  const appRows = apps.kind === "rows" ? apps.rows : [];
  const savedRows = saved.kind === "rows" ? saved.rows : [];
  const tracked = savedRows.filter((r) => r.stage !== "saved");
  const justSaved = savedRows.filter((r) => r.stage === "saved");
  const count = (k: Tab): number | null => k === "searches" ? (searches.kind === "error" ? null : searchRows.length) : (k === "in-app" ? (apps.kind === "error" ? null : appRows.length) : saved.kind === "error" ? null : k === "tracked" ? tracked.length : justSaved.length);

  let body: React.ReactNode;
  if (tab === "searches") {
    const items = searches.kind === "rows"
      ? await Promise.all(searchRows.map(async (r) => {
          const f = jsonToFilters(r.params); // validated again, through the feed's own parser
          return { r, f, fresh: f ? await countNewSince(f, r.last_viewed_at).catch(() => null) : null };
        }))
      : [];
    body = searches.kind === "error" ? <QueryError what="your saved searches" /> : items.length === 0 ? (
      <Empty title="No saved searches yet" hint="Set filters on the board, then choose “Save this search”. You can keep up to 20 and see here what is new since you last looked." cta="Browse roles" />
    ) : (
      <ul className="divide-y divide-border/60 rounded-lg border">
        {items.map(({ r, f, fresh }) => (
          <li key={r.id} className="px-4 py-4">
            <p className="font-medium">{r.name}</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{f ? (describeFilters(f).join(" · ") || "Every role") : "These filters can no longer be read."}</p>
            <p className="mt-2 text-sm">
              {fresh == null ? <span className="text-muted-foreground">New roles unavailable right now</span>
                : fresh > 0 ? <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-medium text-foreground">{fresh} new since you last looked</span>
                : <span className="text-muted-foreground">Nothing new since you last looked</span>}
              <span className="ml-3 text-xs text-muted-foreground">Last looked <LocalTime iso={r.last_viewed_at} dateOnly /></span>
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {f && <form action={openSearch.bind(null, r.id)}><button type="submit" className="inline-flex h-11 items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring md:h-9">Open</button></form>}
              <DeleteSearchButton searchId={r.id} name={r.name} />
            </div>
          </li>
        ))}
      </ul>
    );
  } else if (tab === "in-app") {
    body = apps.kind === "error" ? <QueryError what="your applications" /> : appRows.length === 0 ? (
      <Empty title="No in-app applications yet" hint="Roles posted directly on DevGTM Jobs have an Apply form. When you apply, the hiring team’s updates show up here." cta="Browse roles" />
    ) : (
      <ul className="divide-y divide-border/60 rounded-lg border">
        {appRows.map((a) => {
          const st: AppStatus = isAppStatus(a.status) ? a.status : "received";
          const done = st === "withdrawn" || st === "not_selected";
          return (
            <li key={a.id} className="px-4 py-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Link href={jobPath({ id: a.job_id, title: a.job_title })} className="font-medium underline-offset-4 hover:underline">{a.job_title}</Link>
                {!a.job_open && <Closed />}
              </div>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{a.company_name} · Applied <LocalTime iso={a.created_at} dateOnly /></p>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_TONE[st]}`}>{STATUS_LABELS[st]}</span>
                <span className="text-xs text-muted-foreground">Updated <LocalTime iso={a.status_updated_at} /></span>
              </p>
              <p className="mt-2 max-w-[60ch] text-sm text-muted-foreground">{STATUS_HINTS[st]}</p>
              {!done && <div className="mt-3"><WithdrawButton appId={a.id} title={a.job_title} company={a.company_name} /></div>}
            </li>
          );
        })}
      </ul>
    );
  } else {
    const rows = tab === "tracked" ? tracked : justSaved;
    body = saved.kind === "error" ? <QueryError what={tab === "tracked" ? "your tracked jobs" : "your saved jobs"} /> : rows.length === 0 ? (
      tab === "tracked"
        ? <Empty title="Nothing tracked yet" hint="Apply on a company’s own site, then say “Yes” when we ask if you applied. It lands here and you move it through the stages yourself." cta="Find a role" />
        : <Empty title="No saved jobs" hint="Tap the bookmark on any role to keep it here. Saved roles that close stay on this list, marked Closed." cta="Browse roles" />
    ) : (
      <ul className="divide-y divide-border/60 rounded-lg border">
        {rows.map((r) => {
          const stage: Stage = isStage(r.stage) ? r.stage : "saved";
          return (
            <li key={r.job_id} className="px-4 py-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Link href={jobPath({ id: r.job_id, title: r.job_title })} className="font-medium underline-offset-4 hover:underline">{r.job_title}</Link>
                {!r.job_open && <Closed />}
              </div>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{r.company_name}</p>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${STAGE_TONE[stage]}`}>{STAGE_LABELS[stage]}</span>
                <span className="text-xs text-muted-foreground">Updated <LocalTime iso={r.updated_at} /></span>
              </p>
              {stage === "rejected" && <p className="mt-2 max-w-[60ch] text-sm text-muted-foreground">Not this time. That says little about you; keep going.</p>}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <StageSelect jobId={r.job_id} title={r.job_title} stage={stage} />
                <RemoveButton jobId={r.job_id} title={r.job_title} saved={stage === "saved"} />
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <main className="mx-auto max-w-[900px] px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="text-2xl font-semibold tracking-tight">My applications</h1>
      <p className="mt-1 text-sm text-muted-foreground">Where every application stands. Only you can see this page.</p>
      <nav aria-label="My applications sections" className="mt-5 flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
        {TABS.map(([k, label]) => (
          <Link
            key={k} href={`/me/applications?tab=${k}`} aria-current={k === tab ? "page" : undefined}
            className={`inline-flex min-h-11 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9 md:flex-none ${k === tab ? "bg-background font-medium shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground"}`}
          >
            {label}{count(k) !== null && <span className="font-mono text-xs text-muted-foreground">{count(k)}</span>}
          </Link>
        ))}
      </nav>
      <div className="mt-6">{body}</div>
      <div className="mt-10"><ReoBanner campaign="tracker" /></div>
    </main>
  );
}
