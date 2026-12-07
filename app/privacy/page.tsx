import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What DevGTM Jobs stores, for how long, who can see it, and which cookies it uses.",
  alternates: { canonical: "/privacy" },
};

const Row = ({ what, detail }: { what: string; detail: string }) => (
  <li><p className="font-medium">{what}</p><p className="mt-0.5 text-[15px] leading-relaxed text-muted-foreground">{detail.charAt(0).toUpperCase() + detail.slice(1)}</p></li>
);

export default function Privacy() {
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 sm:py-14">
      <div className="max-w-[680px]">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Privacy</h1>
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">
        You can browse DevGTM Jobs without an account, and without us storing anything about you. This page says what we keep when you do more.
      </p>

      <h2 className="mt-10 text-lg font-semibold tracking-tight">What we store</h2>
      <ul className="mt-3 space-y-4">
        <Row what="Your account" detail="your email address, so you can sign in with a magic link. No password. The same link creates your account the first time." />
        <Row what="Your profile" detail="the name you give us, and only if you choose to: why you are here (find a job, hire or both), your current title, your country and your LinkedIn link. You can edit or clear all of it in your account." />
        <Row what="A default resume" detail="if you choose to save one: a PDF in private storage that only you can open. It is used only to prefill the apply form for roles posted directly here. Remove it any time." />
        <Row what="Applications you send through us" detail="your name, email, an optional LinkedIn link and note, and your resume (PDF). Only roles posted directly on DevGTM Jobs use this. For every other role, you apply on the company's own site and we never see your application." />
        <Row what="Saved jobs and your tracker" detail="the roles you save, and the status you set on roles you applied to elsewhere." />
        <Row what="Saved searches" detail="the name and filters of searches you choose to save (up to 20), so you can reopen them. We do not email you about them. You can delete each one from your account." />
        <Row what="Apply clicks" detail="we count a click on Apply (which role, and your account if you are signed in) to see whether the board is useful." />
        <Row what="Abuse protection" detail="a scrambled (hashed) form of your IP address, kept for 2 days, to stop spam. We cannot turn it back into your IP." />
      </ul>

      <h2 className="mt-10 text-lg font-semibold tracking-tight">How long we keep it</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
        Applications and the resume files that go with them are deleted automatically after 180 days. Your account, profile, saved jobs, saved searches and default resume stay until you delete your account. Account deletion keeps one record for accountability: a random id, the date and counts (for example how many files were removed), with no name or email.
      </p>

      <h2 className="mt-10 text-lg font-semibold tracking-tight">Who sees what</h2>
      <ul className="mt-3 space-y-4">
        <Row what="Employers" detail="only the people who applied to their own role, and only what you put in that application. They cannot see your saved jobs, tracker or other applications." />
        <Row what="You" detail="everything above that belongs to you. This is enforced in the database, not only in the app." />
        <Row what="DevGTM Jobs reviewers" detail="a small team at Reo.Dev can review posted roles and reports. We do not sell or share your data, and we do not show ads." />
      </ul>

      <h2 className="mt-10 text-lg font-semibold tracking-tight">Cookies</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
        One cookie to keep you signed in, only if you sign in. Your light or dark choice is saved in your browser. Forms use Cloudflare Turnstile to tell people from bots. Page views are counted with Vercel Analytics, which does not use cookies or follow you across sites. We do not use advertising or tracking cookies, and company logos are served from our own storage, so your browser does not call another site to load them.
      </p>

      <h2 className="mt-10 text-lg font-semibold tracking-tight">Your choices and contact</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
        You can do the main things yourself, signed in, on your <Link href="/account" className="text-foreground underline underline-offset-4">account page</Link>: edit your profile, download everything we hold about you as a JSON file, or delete your account. Deleting removes your profile, saved jobs, saved searches and default resume and signs you out everywhere. Applications you already sent stay with the employer until the 180-day purge. To see, correct or delete anything else, or to ask us to remove your company, email{" "}
        <a href="mailto:saikrishnacoc2004@gmail.com" className="text-foreground underline underline-offset-4">saikrishnacoc2004@gmail.com</a>. To report a wrong or closed job, use the “Report this job” button on that job.
      </p>


      </div>
    </main>
  );
}
