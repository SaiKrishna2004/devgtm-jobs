import type { Metadata } from "next";
import Link from "next/link";
import { runState } from "@/lib/ingest-watchdog";
import { WORKPLACE_LABELS, FAMILY_LABELS, ago, formatSalary, hasSalary } from "@/lib/format";
import { LocalTime } from "@/components/local-time";
import { QueryError } from "@/components/query-error";
import { queryState } from "@/lib/query-state";
import { sanitizeJobHtml } from "@/lib/sanitize";
import { jobPath } from "@/components/job-row";
import { boardHealth, FAIL_FLAG, sortByHealth, type Health } from "@/lib/board-health";
import { requireAdmin } from "./gate";
import { OptOutButton, ReportButtons, ReviewButtons } from "./admin-actions";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const TABS = [
  ["review", "Review"],
  ["reports", "Reports"],
  ["ingest", "Ingest runs"],
  ["boards", "Boards"],
  ["companies", "Companies"],
  ["audit", "Audit log"],
] as const;
type Tab = (typeof TABS)[number][0];

const REASONS: Record<string, string> = { closed: "Already closed", not_gtm: "Not a GTM role", not_devtool: "Not a dev-tool company", wrong_info: "Wrong information", spam: "Spam" };
const ACTIONS: Record<string, string> = {
  approve_job: "Approved role", reject_job: "Rejected role", close_job: "Closed role", opt_out_company: "Opted company out",
  opt_in_company: "Opted company back in", resolve_report: "Resolved report",
};
const STALE_MS = 26 * 3600 * 1000;

type Queue = {
  id: string; title: string; role_family: string; location: string | null; workplace: string; description_html: string; created_at: string;
  salary_min: number | null; salary_max: number | null; salary_currency: string | null; salary_period: string | null;
  company_name: string; company_domain: string; poster_email: string | null; free_mail: boolean; domain_match: boolean; duplicate_live: boolean;
};

const Empty = ({ title, hint }: { title: string; hint: string }) => (
  <div className="rounded-lg border border-dashed px-6 py-12 text-center"><h2 className="text-base font-medium">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{hint}</p></div>
);
const when = (iso: string) => <LocalTime iso={iso} />;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const { db } = await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as Tab) : "review";
  const q = (sp.q ?? "").trim().slice(0, 60);

  const [{ data: pending }, { count: openReports }, { count: failingBoards }] = await Promise.all([
    db.rpc("admin_pending_count"),
    db.from("job_reports").select("id", { count: "exact", head: true }).is("resolved_at", null),
    db.from("board_state").select("company_id", { count: "exact", head: true }).gte("consecutive_failures", FAIL_FLAG),
  ]);

  let body: React.ReactNode = null;

  if (tab === "review") {
    const res = await db.rpc("admin_review_queue");
    const st = queryState<Queue>(res as { data: Queue[] | null; error: unknown });
    const rows = st.kind === "rows" ? st.rows : [];
    body = st.kind === "error" ? <QueryError what="the review queue" /> : rows.length === 0 ? <Empty title="Nothing to review" hint="New roles from unverified posters show up here, oldest first." /> : (
      <ul className="space-y-6">
        {rows.map((r) => (
          <li key={r.id} className="rounded-lg border">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-muted/40 px-4 py-3 text-[13px]">
              <span className="font-medium">{r.poster_email ?? "unknown poster"}</span>
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${r.free_mail ? "bg-destructive/15 text-destructive" : r.domain_match ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-800 dark:text-amber-300"}`}>
                {r.free_mail ? "Free-mail address" : r.domain_match ? "Email matches the company domain" : "Email does not match the domain"}
              </span>
              {r.duplicate_live && <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">Duplicate of a live role</span>}
              <span className="text-muted-foreground">Company: {r.company_name} ({r.company_domain})</span>
              <span className="text-muted-foreground">Posted {when(r.created_at)} · {ago(r.created_at)}</span>
            </div>
            <article className="px-4 py-5">
              <h2 className="text-xl font-semibold tracking-tight">{r.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {r.company_name} · {FAMILY_LABELS[r.role_family] ?? r.role_family} · {WORKPLACE_LABELS[r.workplace] ?? r.workplace}{r.location ? ` · ${r.location}` : ""}
                {hasSalary(r) ? ` · ${formatSalary(r)}` : ""}
              </p>
              {/* Sanitized again at render, like the job page: a poster can write description_html straight through the API, past our server actions. */}
              <div className="job-desc mt-5 max-h-[420px] max-w-[68ch] overflow-y-auto text-[15px] leading-[1.7]" tabIndex={0} aria-label="Role description" dangerouslySetInnerHTML={{ __html: sanitizeJobHtml(r.description_html) }} />
            </article>
            <div className="border-t px-4 py-3"><ReviewButtons id={r.id} title={r.title} company={r.company_name} /></div>
          </li>
        ))}
      </ul>
    );
  }

  if (tab === "reports") {
    const res = await db.from("job_reports")
      .select("id, reason, note, created_at, job:jobs(id, title, status, company:companies(name))")
      .is("resolved_at", null).order("created_at", { ascending: true }).limit(100);
    type Rep = { id: number; reason: string; note: string | null; created_at: string; job: { id: string; title: string; status: string; company: { name: string } } };
    const st = queryState<Rep>(res);
    const rows = st.kind === "rows" ? st.rows : [];
    body = st.kind === "error" ? <QueryError what="the reports" /> : rows.length === 0 ? <Empty title="No open reports" hint="Reports from job pages show up here." /> : (
      <ul className="divide-y divide-border/60 rounded-lg border">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="font-medium"><Link href={jobPath({ id: r.job.id, title: r.job.title })} className="underline-offset-4 hover:underline">{r.job.title}</Link> <span className="font-normal text-muted-foreground">· {r.job.company.name} · {r.job.status}</span></p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{REASONS[r.reason] ?? r.reason} · {ago(r.created_at)}{r.note ? ` · “${r.note}”` : ""}</p>
            </div>
            <ReportButtons id={r.id} title={r.job.title} />
          </li>
        ))}
      </ul>
    );
  }

  if (tab === "ingest") {
    const res = await db.from("ingest_runs").select("id, started_at, finished_at, companies_checked, jobs_listed, jobs_seen, jobs_new, jobs_closed, errors").order("started_at", { ascending: false }).limit(14);
    type Run = { id: number; started_at: string; finished_at: string | null; companies_checked: number | null; jobs_listed: number | null; jobs_seen: number | null; jobs_new: number | null; jobs_closed: number | null; errors: unknown };
    const st = queryState<Run>(res);
    const rows = st.kind === "rows" ? st.rows : [];
    const last = rows[0];
    const stale = !last || Date.now() - new Date(last.started_at).getTime() > STALE_MS;
    const nErr = (e: unknown) => (Array.isArray(e) ? e.length : 0);
    body = st.kind === "error" ? <QueryError what="the ingest runs" /> : rows.length === 0 ? <Empty title="No ingest runs yet" hint="The daily GitHub Action records each run here." /> : (
      <>
        {stale && <p role="alert" className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">The last ingest started {ago(last?.started_at)}. It should run every 24 hours. Check the GitHub Action.</p>}
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">The last 14 ingest runs</caption>
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr>{["Started", "Boards", "Listings", "Kept", "New", "Closed", "Result"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((r, i) => {
                const flag = i === 0 && stale;
                return (
                  <tr key={r.id}>
                    <td className="px-3 py-2">{flag && <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full bg-destructive" />}{when(r.started_at)}{flag && <span className="sr-only"> (overdue)</span>}</td>
                    <td className="px-3 py-2 font-mono">{r.companies_checked ?? "–"}</td>
                    <td className="px-3 py-2 font-mono">{r.jobs_listed ?? "–"}</td>
                    <td className="px-3 py-2 font-mono">{r.jobs_seen ?? "–"}</td>
                    <td className="px-3 py-2 font-mono">{r.jobs_new ?? "–"}</td>
                    <td className="px-3 py-2 font-mono">{r.jobs_closed ?? "–"}</td>
                    <td className={`px-3 py-2 font-mono ${nErr(r.errors) ? "text-destructive" : ""}`}>{(() => { const st = runState(r, Date.now()); return st === "running" ? "running" : st === "failed" ? "failed" : nErr(r.errors) ? `${nErr(r.errors)} errors` : "ok"; })()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  if (tab === "boards") {
    const res = await db.from("board_state").select("company_id, consecutive_failures, last_ok_at, last_checked_at, last_changed_at, last_error, last_duration_ms, listing_count, kept_count, rejected_title, company:companies(name, domain, ats)");
    type Bd = { company_id: string; consecutive_failures: number; last_ok_at: string | null; last_checked_at: string | null; last_changed_at: string | null; last_error: string | null; last_duration_ms: number | null; listing_count: number; kept_count: number; rejected_title: number; company: { name: string; domain: string; ats: string } | null };
    const st = queryState<Bd>(res as unknown as { data: Bd[] | null; error: unknown });
    const rows = st.kind === "rows" ? sortByHealth(st.rows.map((r) => ({ ...r, name: r.company?.name ?? "(removed)", health: boardHealth(r) }))) : [];
    const tone: Record<Health, string> = { failing: "bg-destructive/15 text-destructive", stale: "bg-destructive/15 text-destructive", empty: "bg-amber-500/15 text-amber-700 dark:text-amber-300", slow: "bg-amber-500/15 text-amber-700 dark:text-amber-300", unknown: "bg-muted text-muted-foreground", ok: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" };
    const counts = rows.reduce<Record<string, number>>((m, r) => ((m[r.health.status] = (m[r.health.status] ?? 0) + 1), m), {});
    body = st.kind === "error" ? <QueryError what="the board health" /> : rows.length === 0 ? <Empty title="No boards checked yet" hint="Board health appears after the next ingest run." /> : (
      <>
        <p className="mb-3 text-sm text-muted-foreground">{rows.length} boards. {counts.failing ?? 0} failing (flagged after {FAIL_FLAG} failed runs in a row), {counts.stale ?? 0} stale, {counts.slow ?? 0} slow, {counts.empty ?? 0} empty.</p>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="sr-only">Every board, worst first</caption>
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr>{["Company", "Status", "Last OK", "Fetch", "Listed / kept"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((r) => (
                <tr key={r.company_id}>
                  <td className="px-3 py-2"><p className="font-medium">{r.name}</p><p className="text-[13px] text-muted-foreground">{r.company?.ats} · {r.company?.domain}</p></td>
                  <td className="px-3 py-2"><span className={`rounded px-1.5 py-0.5 text-xs font-medium ${tone[r.health.status]}`}>{r.health.status}</span><p className="mt-1 max-w-[28ch] text-[13px] text-muted-foreground">{r.health.why}</p></td>
                  <td className="px-3 py-2 text-muted-foreground">{r.last_ok_at ? when(r.last_ok_at) : "never"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.last_duration_ms != null ? `${(r.last_duration_ms / 1000).toFixed(1)} s` : "-"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.listing_count} / {r.kept_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  if (tab === "companies") {
    let query = db.from("companies").select("id, name, domain, opted_out").order("name").limit(60);
    // Escape the LIKE wildcards so the search is a plain "contains".
    if (q) query = query.or(`name.ilike.%${q.replace(/[%_\\,()]/g, " ")}%,domain.ilike.%${q.replace(/[%_\\,()]/g, " ")}%`);
    const res = await query;
    type Co = { id: string; name: string; domain: string; opted_out: boolean };
    const st = queryState<Co>(res);
    const rows = st.kind === "rows" ? st.rows : [];
    body = (
      <>
        <form action="/admin" className="mb-4 flex gap-2" role="search">
          <input type="hidden" name="tab" value="companies" />
          <label htmlFor="q" className="sr-only">Search companies</label>
          <input id="q" name="q" defaultValue={q} placeholder="Search by name or domain" maxLength={60} className="h-11 w-full max-w-sm rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9" />
          <button className="inline-flex h-11 items-center rounded-lg border px-4 text-sm font-medium hover:bg-accent md:h-9">Search</button>
        </form>
        {st.kind === "error" ? <QueryError what="the companies" /> : rows.length === 0 ? <Empty title="No company matches" hint="Try a shorter name or the domain." /> : (
          <ul className="divide-y divide-border/60 rounded-lg border">
            {rows.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{c.name}</p><p className="truncate text-[13px] text-muted-foreground">{c.domain}</p></div>
                {c.opted_out && <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-xs font-medium text-destructive">Opted out</span>}
                <OptOutButton id={c.id} name={c.name} optedOut={c.opted_out} />
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  if (tab === "audit") {
    const res = await db.rpc("admin_audit_log", { p_limit: 100 });
    type Log = { id: number; created_at: string; admin_email: string | null; action: string; target_id: string | null; target_label: string | null; note: string | null };
    const st = queryState<Log>(res as { data: Log[] | null; error: unknown });
    const rows = st.kind === "rows" ? st.rows : [];
    body = st.kind === "error" ? <QueryError what="the audit log" /> : rows.length === 0 ? <Empty title="No admin actions yet" hint="Approvals, rejections, closures and opt-outs are logged here." /> : (
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[620px] text-left text-sm">
          <caption className="sr-only">The latest 100 admin actions</caption>
          <thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr>{["When", "Who", "What", "Target"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-border/60">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap px-3 py-2">{when(r.created_at)}</td>
                <td className="px-3 py-2">{r.admin_email ?? "unknown"}</td>
                <td className="px-3 py-2">{ACTIONS[r.action] ?? r.action}</td>
                <td className="px-3 py-2"><span className="font-medium">{r.target_label ?? r.target_id}</span>{r.note ? <span className="text-muted-foreground"> · {r.note}</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const badge = (k: Tab) => (k === "review" ? (pending as number) : k === "reports" ? (openReports ?? 0) : k === "boards" ? (failingBoards ?? 0) : 0);

  return (
    <main className="mx-auto max-w-[1000px] px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
      <nav aria-label="Admin sections" className="mt-5 flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
        {TABS.map(([k, label]) => (
          <Link
            key={k} href={`/admin?tab=${k}`} aria-current={k === tab ? "page" : undefined}
            className={`inline-flex min-h-11 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9 md:flex-none ${k === tab ? "bg-background font-medium shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground"}`}
          >
            {label}{badge(k) > 0 && <span className="rounded-full bg-brand px-1.5 text-xs font-medium text-brand-foreground">{badge(k)}</span>}
          </Link>
        ))}
      </nav>
      <div className="mt-6">{body}</div>
    </main>
  );
}
