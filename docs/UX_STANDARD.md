# UX standard (the bar every page must meet)

Written 7 Dec after live testing showed the app worked but felt unfinished. Reference bar: Linear, Vercel dashboard, Ashby job boards, Wellfound.
Every item below is a rule. /ship-check and the design-critic agent check against this file.

## A. Rules for every page
1. Every action gives feedback: button shows a pending state ("Publishing..."), then a toast ("Role published", "Role closed", "Saved"). No silent actions.
2. Destructive or public actions ask first: close a role, delete, reject, publish. Use a confirm dialog that names the thing ("Close 'Senior AE'? It leaves the public board. You can reopen it.") with Cancel as the default focus. Reversible actions also offer Undo in the toast.
3. Forms: a red * on required fields, "(optional)" on the rest, inline errors under the field (not only at the bottom), the first error is focused, values are never lost on error or preview.
4. Empty states explain and offer the next step ("No roles yet. Post your first role").
5. Loading: skeletons that match the layout, never a blank screen.
6. Mobile first: test at 360, 390 and 768 px. Nothing wraps awkwardly, tap targets are at least 44 px, sticky primary actions where it helps.
7. Accessibility: visible focus ring, labels on every control, aria-live for toasts and errors, colour contrast AA in light and dark.
8. Copy: short and plain, no jargon, consistent verbs (Post a role / Publish / Close / Reopen).
9. URLs hold state: filters, sort, search and page live in the URL, so back works and links are shareable.

## B. Feed (/)
- Sort control next to search: Newest (default), Highest salary, Company A-Z.
- Filters: Role, Territory, Workplace, Posted within (24 h / 7 d / 30 d), Salary shown, Founding, Company.
- Desktop: sidebar filters with checkboxes and counts. Mobile: a "Filters (n)" button opens a sheet with checkboxes, a sticky "Show N roles" button and "Clear all".
- Active filter chips above the list, each with an x, plus "Clear all".
- Result count reflects filters ("214 roles"). Empty result: "No roles match" + "Clear filters".
- Header on mobile: one line. Logo, Post, Dashboard, theme.

## C. Job page (/jobs/[slug])
- Above the fold: title, company, location, workplace, salary, posted date, Apply.
- Save button (phase 6). Share/copy link with a "Link copied" toast.
- "Report this job" opens a small form with a reason and a thank-you state.

## D. Login (/login)
- One field, a clear "Check your email" state that names the address, a 60 s resend timer, a "Check your spam folder" line, a "use a different email" link.

## E. Post a role (/post)
- Steps shown: Details, Preview, Publish. Required markers. A note about personal email meaning review.
- After publishing: the dashboard with a toast saying "Live" or "In review, usually within 24 h".

## F. Dashboard (/dashboard)
- Table or cards per role: status badge (Live / In review / Closed / Rejected), posted date, applicants count, views or apply clicks if available.
- Actions per role in a menu: Edit, View, Close (confirm), Reopen, Applicants.
- Closed roles in their own section or filter.
- Applicants page: name, email, date, resume download, empty state.

## F2. Account (added 7 Dec after Sai found it missing)
- Signing in also signs you up, and the page says so.
- First sign-in asks for a name and why you're here, then gets out of the way.
- Every signed-in page shows who you are and offers Sign out in one tap.
- /account lets you edit your profile, keep a default resume, download your data and delete your account.

## G. Done means
Every page passes A1-A9 at 390 px and 1280 px, light and dark, and the Playwright smoke test covers: browse, filter, sort, open a job, sign in page, post with preview, close with confirm.
