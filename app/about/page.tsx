import type { Metadata } from "next";
import { LocalTime } from "@/components/local-time";
import { createClient } from "@/lib/supabase/server";
import { ReoLink } from "@/components/reo-link";
import { getHeadlineRoles, getStats } from "@/lib/jobs";

export const metadata: Metadata = {
  title: "About",
  description: "How DevGTM Jobs finds and verifies GTM jobs at dev-tool and infra companies, and how often it updates.",
  alternates: { canonical: "/about" },
};
export const revalidate = 600;

const LAYERS: [string, string][] = [
  ["Companies are checked automatically, then approved.", "A company is added only if its hiring system provably belongs to it (the board and its website point at each other) and it shows a developer signal, such as a public GitHub organisation or developer docs. An admin then approves it. 110 companies pass today. We do not scrape job boards that list everything."],
  ["Jobs come from the company's own careers page only.", "We read the public feed of the company's own hiring system (Ashby, Greenhouse, Lever or Recruitee) and check that the Apply link points back to the company."],
  ["A fixed rule decides what counts as a GTM role.", "Sales, solutions, developer relations, marketing, revenue operations, customer success and partnerships. No AI guesses: the same title always gets the same answer."],
  ["Twice a day we look again.", "A role disappears from the board only when the company's page loads fine and no longer lists it, so a bad day on their side never wipes the board."],
  ["You can tell us it's wrong.", "Every job has a “Report this job” button. Reports go to a person, and wrong or closed roles are removed."],
];

export default async function About() {
  const [last, stats] = await Promise.all([
    createClient().then((s) => s.rpc("last_ingest_at")).then((r) => (typeof r.data === "string" ? r.data : null)).catch(() => null),
    Promise.all([getHeadlineRoles(), getStats()]).then(([roles, st]) => ({ roles, companies: st.companies })).catch(() => ({ roles: 0, companies: 0 })),
  ]);
  const { roles, companies } = stats;
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 sm:py-14">
      <div className="max-w-[680px]">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">About DevGTM Jobs</h1>
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">
        A job board for go-to-market people at developer-tool and infrastructure companies: sales, solutions, developer relations, marketing, revenue operations, customer success and partnerships. Built by{" "}
        <ReoLink campaign="about" className="text-foreground underline underline-offset-4">Reo.Dev</ReoLink>.
      </p>
      {roles > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Right now: <span className="font-medium text-foreground">{roles.toLocaleString("en-US")}</span> live roles at <span className="font-medium text-foreground">{companies}</span> companies.
        </p>
      )}

      <h2 className="mt-10 text-lg font-semibold tracking-tight">How we keep it accurate</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">Accuracy is the point. If we are not sure about a detail, we show nothing rather than something wrong. Five checks:</p>
      <ol className="mt-4 space-y-5">
        {LAYERS.map(([head, body], i) => (
          <li key={head} className="flex gap-3">
            <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft font-mono text-xs font-medium text-foreground">{i + 1}</span>
            <div><p className="font-medium">{head}</p><p className="mt-0.5 text-[15px] leading-relaxed text-muted-foreground">{body}</p></div>
          </li>
        ))}
      </ol>

      <h2 className="mt-10 text-lg font-semibold tracking-tight">How often it updates</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
        Twice a day, at 03:17 and 15:17 UTC. {last ? <>The board was last refreshed <LocalTime iso={last} className="font-medium text-foreground" />.</> : "Refreshed twice a day."}
      </p>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
        Pay is shown only when the company states it. It is labelled <span className="text-foreground">base</span> or <span className="text-foreground">OTE</span> when the posting says which, and shown in the company&apos;s own currency. The dollar figure beside it is an estimate.
      </p>

      <h2 className="mt-10 text-lg font-semibold tracking-tight">About Reo.Dev</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
        DevGTM Jobs is a free project from Reo.Dev, which builds go-to-market software for developer-tool companies. Landed your next role at a top tech company?{" "}
        <ReoLink campaign="about" className="text-foreground underline underline-offset-4">Try Reo free to sell better</ReoLink>.
      </p>


      </div>
    </main>
  );
}
