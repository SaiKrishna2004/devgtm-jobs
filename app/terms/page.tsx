import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms",
  description: "The plain-language rules for using DevGTM Jobs.",
  alternates: { canonical: "/terms" },
};

const SECTIONS: [string, string][] = [
  ["What this is", "DevGTM Jobs is a free job board for sales, solutions, developer relations, marketing, revenue operations, customer success and partnerships roles at developer-tool and infrastructure companies. It is a project by Reo.Dev. Using the site means you accept these terms."],
  ["Jobs are the company's, not ours", "Most roles are read from the company's own careers page, and you apply on that page. We do not hire for these companies, we do not guarantee a role is still open, and we are not a party to anything between you and an employer. Pay, when shown, is what the company published."],
  ["If you post a role", "Post only roles you are allowed to post, for a real company, with accurate details. We may hold a role for review, reject it, or close it, and we may suspend an account or block an email address or domain that posts something false, misleading or unrelated. Do not post anything illegal or discriminatory."],
  ["If you apply or save jobs", "Give true information. Your application goes to the poster of that role, as described on the privacy page. Do not use the site to send spam or to collect other people's details."],
  ["Fair use", "Browse and read as much as you like. Do not scrape the site at a rate that harms it, probe it for weaknesses, or try to get around its limits. If you find a security problem, please report it rather than use it."],
  ["Accounts", "You sign in with an emailed link. You are responsible for your inbox. You can delete your account from the account page, which also removes what the privacy page says it removes."],
  ["No promises", "The site is provided as it is, free of charge. We try to keep it accurate and available but we do not promise either, and we are not liable for losses from using it, to the extent the law allows. We may change the site or these terms; the date below shows the latest version."],
  ["Contact", "Questions or a role to remove: use the Report button on a job, or the contact address on the privacy page."],
];

export default function Terms() {
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 sm:py-14">
      <div className="max-w-[680px]">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Terms</h1>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">The short, plain version. Last updated 8 December 2026.</p>
        {SECTIONS.map(([h, b]) => (
          <section key={h}>
            <h2 className="mt-8 text-lg font-semibold tracking-tight">{h}</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{b}</p>
          </section>
        ))}
        <p className="mt-10 text-sm text-muted-foreground">See also the <Link href="/privacy" className="text-foreground underline underline-offset-4">privacy page</Link> and <Link href="/about" className="text-foreground underline underline-offset-4">how we keep the board accurate</Link>.</p>
      </div>
    </main>
  );
}
