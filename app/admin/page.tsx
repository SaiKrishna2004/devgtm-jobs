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
import { PAGE_SIZE, pageOf, slaState } from "@/lib/admin-review";
import { requireAdmin } from "./gate";
import { BlockForm, BulkReview, JobAdminButtons, OptOutButton, ReportButtons, ReviewButtons, SelectBox, UnblockButton, UserButtons } from "./admin-actions";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const TABS = [
  ["overview", "Overview"],
  ["review", "Review"],
  ["reports", "Reports"],
  ["jobs", "Jobs"],
  ["users", "Users"],
  ["blocklist", "Blocklist"],
  ["ingest", "Ingest runs"],
  ["boards", "Boards"],
  ["companies", "Companies"],
  ["audit", "Audit log"],
] as const;
type Tab = (typeof TABS)[number][0];

const REASONS: Record<string, string> = { closed: "Already closed", not_gtm: "Not a GTM role", not_devtool: "Not a dev-tool company", wrong_info: "Wrong information", spam: "Spam" };
const ACTIONS: Record<string, string> = {
  approve_job: "Approved role", reject_job: "Rejected role", close_job: "Closed role", opt_out_company: "Opted company out",
  opt_in_company: "Opted company back in", resolve_report: "Resolved report", reopen_job: "Reopened role", set_application_status: "Changed application status",
  make_admin: "Made admin", remove_admin: "Removed admin", suspend_user: "Suspended user", unsuspend_user: "Unsuspended user",
  block_email: "Blocked email or domain", unblock_email: "Unblocked email or domain",
};
const STATUS_TONE: Record<string, string> = {
  live: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400", pending: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  closed: "bg-muted text-muted-foreground", rejected: "bg-destructive/15 text-destructive",
};
const SOURCES = ["direct", "greenhouse", "ashby", "lever", "smartrecruiters", "recruitee"];
const STALE_MS = 15 * 3600 * 1000;   // two runs a day: 15 h without one is late

type Queue = {
  id: string; title: string; role_family: string; location: string | null; workplace: string; description_html: string; created_at: string;
  salary_min: number | null; salary_max: number | null; salary_currency: string | null; salary_period: string | null;
  company_name: string; company_domain: string; poster_id: string | null; poster_email: string | null; free_mail: boolean; domain_match: boolean; duplicate_live: boolean;
  poster_posts: number | null; poster_live: number | null; poster_rejected: number | null; poster_closed: number | null; poster_signed_up: string | null;
};
type Overview = {
  live_roles: number; new_today: number; new_week: number; pending: number; pending_oldest: string | null; open_reports: number;
  applications_week: number; apply_clicks_week: number; signups_week: number; suspended_users: number; failing_boards: number;
  last_ingest: { id: number; started_at: string; finished_at: string | null; errors: number } | null;
  banner_clicks: Record<string, { week: number; total: number }>;
};
const SLA_LABEL = { ok: "", due: "Review soon", overdue: "Over 24 h" } as const;
const PLACEMENTS = [["header", "Header"], ["inline", "Inline, in the feed"], ["tracker", "My jobs"], ["about", "About page"]] as const;

function Stat({ label, value, hint, tone, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "bad"; href?: string }) {
  const body = (
    <>
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums tracking-tight ${tone === "bad" ? "text-destructive" : ""}`}>{value}</p>
      {hint ? <p className={`mt-0.5 text-[13px] ${tone === "bad" ? "font-medium text-destructive" : "text-muted-foreground"}`}>{hint}</p> : null}
    </>
  );
  const box = "block rounded-lg border px-4 py-3";
  return href ? <Link href={href} className={`${box} outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring`}>{body}</Link> : <div className={box}>{body}</div>;
}

function Pager({ href, page, total }: { href: (p: number) => string; page: number; total: number }) {
  const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = "inline-flex h-11 items-center rounded-lg border px-4 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring md:h-9";
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm">
      {page > 1 ? <Link href={href(page - 1)} className={link} rel="prev">Previous</Link> : <span />}
      <span className="text-muted-foreground">Page {page} of {last} · {total} total</span>
      {page < last ? <Link href={href(page + 1)} className={link} rel="next">Next</Link> : <span />}
    </nav>
  );
}

const Empty = ({ title, hint }: { title: string; hint: string }) => (
  <div className="rounded-lg border border-dashed px-6 py-12 text-center"><h2 className="text-base font-medium">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{hint}</p></div>
);
const when = (iso: string) => <LocalTime iso={iso} />;
const input = "h-11 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9";
const searchBtn = "inline-flex h-11 items-center rounded-lg border px-4 text-sm font-medium hover:bg-accent md:h-9";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; status?: string; source?: string; page?: string }> }) {
  const { db, uid } = await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as Tab) : "overview";
  const page = pageOf(sp.page);
  const q = (sp.q ?? "").trim().slice(0, 60);

  const [{ data: pending }, { count: openReports }, { count: failingBoards }] = await Promise.all([
    db.rpc("admin_pending_count"),
    db.from("job_reports").select("id", { count: "exact", head: true }).is("resolved_at", null),
    db.from("board_state").select("company_id", { count: "exact", head: true }).gte("consecutive_failures", FAIL_FLAG),
  ]);

  let body: React.ReactNode = null;

  if (tab === "overview") {
    const res = await db.rpc("admin_overview");
    const o = (res.data ?? null) as Overview | null;
    const now = Date.now();
    const sla = slaState(o?.pending_oldest, now);
    const li = o?.last_ingest ?? null;
    const liState = !li ? "none" : li.finished_at ? (li.errors > 0 ? "errors" : "ok") : now - Date.parse(li.started_at) > 20 * 60_000 ? "failed" : "running";
    const liStale = li ? now - Date.parse(li.started_at) > STALE_MS : true;
    body = res.error || !o ? <QueryError what="the overview" /> : (
      <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Live roles" value={o.live_roles.toLocaleString("en-US")} hint={`${o.new_today.toLocaleString("en-US")} today · ${o.new_week.toLocaleString("en-US")} this week`} />
          <Stat
            label="Waiting for review" value={o.pending} href="/admin?tab=review"
            hint={o.pending ? <>Oldest {ago(o.pending_oldest)}{sla !== "ok" ? ` · ${SLA_LABEL[sla]}` : ""}</> : "Nothing waiting"}
            tone={sla === "overdue" ? "bad" : undefined}
          />
          <Stat label="Open reports" value={o.open_reports} href="/admin?tab=reports" />
          <Stat label="Failing boards" value={o.failing_boards} href="/admin?tab=boards" hint={o.failing_boards ? `${FAIL_FLAG}+ failed runs in a row` : "All boards healthy"} tone={o.failing_boards ? "bad" : undefined} />
          <Stat label="Applications this week" value={o.applications_week} />
          <Stat label="Apply clicks this week" value={o.apply_clicks_week} />
          <Stat label="Sign-ups this week" value={o.signups_week} href="/admin?tab=users" hint={o.suspended_users ? `${o.suspended_users} suspended` : undefined} />
          <Stat
            label="Last ingest" href="/admin?tab=ingest"
            value={liState === "none" ? "Never" : liState === "ok" ? "OK" : liState === "errors" ? `${li?.errors} ${li?.errors === 1 ? "error" : "errors"}` : liState === "running" ? "Running" : "Failed"}
            hint={li ? `Started ${ago(li.started_at)}${liStale ? " · overdue" : ""}` : "No runs yet"}
            tone={liState === "failed" || liState === "errors" || liStale ? "bad" : undefined}
          />
        </div>
        <h2 className="mt-8 text-base font-semibold">Reo banner clicks</h2>
        <p className="mt-1 text-sm text-muted-foreground">Counted on our server when a visitor clicks a Reo link, by where the link sits.</p>
        <div className="mt-3 overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[360px] text-left text-sm">
            <caption className="sr-only">Reo banner clicks by placement</caption>
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr><th scope="col" className="px-3 py-2 font-medium">Placement</th><th scope="col" className="px-3 py-2 text-right font-medium">Last 7 days</th><th scope="col" className="px-3 py-2 text-right font-medium">All time</th></tr></thead>
            <tbody className="divide-y divide-border/60">
              {PLACEMENTS.map(([k, label]) => (
                <tr key={k}><th scope="row" className="px-3 py-2 font-normal">{label}</th><td className="px-3 py-2 text-right font-mono">{o.banner_clicks?.[k]?.week ?? 0}</td><td className="px-3 py-2 text-right font-mono">{o.banner_clicks?.[k]?.total ?? 0}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  if (tab === "review") {
    const res = await db.rpc("admin_review_queue_v2");
    const st = queryState<Queue>(res as { data: Queue[] | null; error: unknown });
    const rows = st.kind === "rows" ? st.rows : [];
    const now = Date.now();
    body = st.kind === "error" ? <QueryError what="the review queue" /> : rows.length === 0 ? <Empty title="Nothing to review" hint="New roles from unverified posters show up here, oldest first." /> : (
      <BulkReview ids={rows.map((r) => r.id)}>
        <ul className="space-y-6">
          {rows.map((r) => {
            const sla = slaState(r.created_at, now);
            const others = r.poster_posts ?? 0;
            return (
              <li key={r.id} className="rounded-lg border">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-muted/40 px-4 py-3 text-[13px]">
                  <SelectBox id={r.id} label={r.title} />
                  <span className="font-medium">{r.poster_email ?? "unknown poster"}</span>
                  <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${r.free_mail ? "bg-destructive/15 text-destructive" : r.domain_match ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-800 dark:text-amber-300"}`}>
                    {r.free_mail ? "Free-mail address" : r.domain_match ? "Email matches the company domain" : "Email does not match the domain"}
                  </span>
                  {r.duplicate_live && <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">Duplicate of a live role</span>}
                  {sla !== "ok" && <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${sla === "overdue" ? "bg-destructive/15 text-destructive" : "bg-amber-500/15 text-amber-800 dark:text-amber-300"}`}>{SLA_LABEL[sla]}</span>}
                  <span className="text-muted-foreground">Company: {r.company_name} ({r.company_domain})</span>
                  <span className="text-muted-foreground">Posted {when(r.created_at)} · {ago(r.created_at)}</span>
                  <span className="basis-full text-muted-foreground">
                    {others === 0 ? "First role from this poster." : `Poster history: ${others} other ${others === 1 ? "role" : "roles"} (${r.poster_live ?? 0} live, ${r.poster_rejected ?? 0} rejected, ${r.poster_closed ?? 0} closed).`}
                    {r.poster_signed_up ? <> Signed up {ago(r.poster_signed_up)}.</> : null}
                  </span>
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
            );
          })}
        </ul>
      </BulkReview>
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

  if (tab === "jobs") {
    const status = ["live", "pending", "closed", "rejected"].includes(sp.status ?? "") ? sp.status! : "";
    const source = SOURCES.includes(sp.source ?? "") ? sp.source! : "";
    const res = await db.rpc("admin_jobs", { p_q: q || null, p_status: status || null, p_source: source || null, p_offset: (page - 1) * PAGE_SIZE });
    type J = { id: string; title: string; status: string; source: string; company_name: string; first_seen_at: string; closed_by_admin: boolean; admin_closed_reason: string | null; total_count: number };
    const st = queryState<J>(res as { data: J[] | null; error: unknown });
    const rows = st.kind === "rows" ? st.rows : [];
    const total = rows[0]?.total_count ?? 0;
    const qs = (p: number) => `/admin?${new URLSearchParams({ tab: "jobs", ...(q ? { q } : {}), ...(status ? { status } : {}), ...(source ? { source } : {}), page: String(p) })}`;
    body = (
      <>
        <form action="/admin" className="mb-4 flex flex-wrap items-end gap-2" role="search">
          <input type="hidden" name="tab" value="jobs" />
          <div><label htmlFor="q" className="block text-[13px] text-muted-foreground">Title or company</label><input id="q" name="q" defaultValue={q} maxLength={60} placeholder="Search every job" className={`${input} w-full min-w-[12rem] sm:w-64`} /></div>
          <div><label htmlFor="status" className="block text-[13px] text-muted-foreground">Status</label>
            <select id="status" name="status" defaultValue={status} className={input}><option value="">Any</option>{["live", "pending", "closed", "rejected"].map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
          <div><label htmlFor="source" className="block text-[13px] text-muted-foreground">Source</label>
            <select id="source" name="source" defaultValue={source} className={input}><option value="">Any</option>{SOURCES.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
          <button className={searchBtn}>Search</button>
        </form>
        {st.kind === "error" ? <QueryError what="the jobs" /> : rows.length === 0 ? <Empty title="No job matches" hint="Try a shorter title or clear the filters." /> : (
          <>
            <ul className="divide-y divide-border/60 rounded-lg border">
              {rows.map((j) => (
                <li key={j.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {j.status === "live" ? <Link href={jobPath({ id: j.id, title: j.title })} className="underline-offset-4 hover:underline">{j.title}</Link> : j.title}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
                      <span>{j.company_name}</span><span aria-hidden>·</span><span>{j.source}</span><span aria-hidden>·</span><span>first seen {ago(j.first_seen_at)}</span>
                      <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_TONE[j.status] ?? "bg-muted"}`}>{j.status}{j.closed_by_admin ? " by admin" : ""}</span>
                    </p>
                    {j.closed_by_admin && j.admin_closed_reason ? <p className="mt-0.5 text-[13px] text-muted-foreground">Reason: {j.admin_closed_reason}</p> : null}
                  </div>
                  <JobAdminButtons id={j.id} title={j.title} status={j.status} />
                </li>
              ))}
            </ul>
            <Pager href={qs} page={page} total={total} />
          </>
        )}
      </>
    );
  }

  if (tab === "users") {
    const [res, { count: adminCount }] = await Promise.all([
      db.rpc("admin_users", { p_q: q || null, p_offset: (page - 1) * PAGE_SIZE }),
      db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin"),
    ]);
    type U = { id: string; email: string; full_name: string | null; role: string; intent: string | null; created_at: string; posts: number; applications: number; suspended_at: string | null; suspended_reason: string | null; blocked: boolean; total_count: number };
    const st = queryState<U>(res as { data: U[] | null; error: unknown });
    const rows = st.kind === "rows" ? st.rows : [];
    const total = rows[0]?.total_count ?? 0;
    const qs = (p: number) => `/admin?${new URLSearchParams({ tab: "users", ...(q ? { q } : {}), page: String(p) })}`;
    body = (
      <>
        <form action="/admin" className="mb-4 flex gap-2" role="search">
          <input type="hidden" name="tab" value="users" />
          <label htmlFor="q" className="sr-only">Search users</label>
          <input id="q" name="q" defaultValue={q} maxLength={60} placeholder="Search by email or name" className={`${input} w-full max-w-sm`} />
          <button className={searchBtn}>Search</button>
        </form>
        {st.kind === "error" ? <QueryError what="the users" /> : rows.length === 0 ? <Empty title="No user matches" hint="Try part of an email address or a name." /> : (
          <>
            <ul className="divide-y divide-border/60 rounded-lg border">
              {rows.map((u) => (
                <li key={u.id} className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <span className="break-all">{u.email}</span>
                      {u.role === "admin" && <span className="rounded bg-brand-soft px-1.5 py-0.5 text-xs font-medium text-brand">Admin</span>}
                      {u.suspended_at && <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-xs font-medium text-destructive">Suspended</span>}
                      {u.blocked && <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-xs font-medium text-destructive">Blocked</span>}
                    </p>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      {u.full_name ? `${u.full_name} · ` : ""}{u.intent ? `${u.intent} · ` : "no intent set · "}joined {when(u.created_at)} · {u.posts} {u.posts === 1 ? "post" : "posts"} · {u.applications} {u.applications === 1 ? "application" : "applications"}
                    </p>
                    {u.suspended_at && u.suspended_reason ? <p className="mt-0.5 text-[13px] text-muted-foreground">Suspended {ago(u.suspended_at)}: {u.suspended_reason}</p> : null}
                  </div>
                  <UserButtons id={u.id} email={u.email} isAdmin={u.role === "admin"} isSelf={u.id === uid} suspended={!!u.suspended_at} adminCount={adminCount ?? 0} />
                </li>
              ))}
            </ul>
            <Pager href={qs} page={page} total={total} />
          </>
        )}
      </>
    );
  }

  if (tab === "blocklist") {
    const res = await db.rpc("admin_blocklist");
    type B = { value: string; note: string | null; created_at: string; added_by: string | null };
    const st = queryState<B>(res as { data: B[] | null; error: unknown });
    const rows = st.kind === "rows" ? st.rows : [];
    body = (
      <>
        <p className="mb-4 max-w-[68ch] text-sm text-muted-foreground">A blocked address, or anyone at a blocked domain, can&apos;t sign up, and an existing account on the list can&apos;t post roles. This uses the same list that stops alert emails. It does not delete accounts: suspend a user for that.</p>
        <BlockForm />
        {st.kind === "error" ? <QueryError what="the blocklist" /> : rows.length === 0 ? <Empty title="Nothing is blocked" hint="Add an email address or a domain above." /> : (
          <ul className="divide-y divide-border/60 rounded-lg border">
            {rows.map((b) => (
              <li key={b.value} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium"><span className="break-all">{b.value}</span> <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground">{b.value.startsWith("@") ? "Domain" : "Address"}</span></p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">Added {when(b.created_at)}{b.added_by ? ` by ${b.added_by}` : ""}{b.note ? ` · ${b.note}` : ""}</p>
                </div>
                <UnblockButton value={b.value} />
              </li>
            ))}
          </ul>
        )}
      </>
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
    body = st.kind === "error" ? <QueryError what="the audit log" /> : rows.length === 0 ? <Empty title="No admin actions yet" hint="Approvals, rejections, closures, role and suspension changes, blocks and opt-outs are logged here." /> : (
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
      <nav aria-label="Admin sections" className="mt-5 flex gap-1 overflow-x-auto rounded-lg border bg-muted/40 p-1 [scrollbar-width:thin]">
        {TABS.map(([k, label]) => (
          <Link
            key={k} href={`/admin?tab=${k}`} aria-current={k === tab ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9 md:flex-none ${k === tab ? "bg-background font-medium shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground"}`}
          >
            {label}{badge(k) > 0 && <span className="rounded-full bg-brand px-1.5 text-xs font-medium text-brand-foreground">{badge(k)}</span>}
          </Link>
        ))}
      </nav>
      <div className="mt-6">{body}</div>
    </main>
  );
}
