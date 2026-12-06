/** Statuses an employer sets on an in-app application, and the one only the applicant can set. Mirrors migration 0010. */
export const EMPLOYER_STATUSES = ["received", "reviewing", "shortlisted", "interviewing", "offer", "not_selected"] as const;
export type EmployerStatus = (typeof EMPLOYER_STATUSES)[number];
export type AppStatus = EmployerStatus | "withdrawn";

export const isEmployerStatus = (s: unknown): s is EmployerStatus => EMPLOYER_STATUSES.includes(s as EmployerStatus);
export const isAppStatus = (s: unknown): s is AppStatus => isEmployerStatus(s) || s === "withdrawn";

export const STATUS_LABELS: Record<AppStatus, string> = {
  received: "Received",
  reviewing: "In review",
  shortlisted: "Shortlisted",
  interviewing: "Interviewing",
  offer: "Offer",
  not_selected: "Not selected",
  withdrawn: "Withdrawn",
};

/** What the candidate reads next to the chip. Plain and kind; "not selected" never sounds like a verdict on them. */
export const STATUS_HINTS: Record<AppStatus, string> = {
  received: "The hiring team has your application.",
  reviewing: "Someone is looking at your application.",
  shortlisted: "You are on the shortlist.",
  interviewing: "You are in the interview process.",
  offer: "They have made you an offer.",
  not_selected: "They chose to go in a different direction this time. That says little about you; roles get filled for many reasons. Keep going.",
  withdrawn: "You withdrew this application.",
};

export const STATUS_TONE: Record<AppStatus, string> = {
  received: "bg-muted text-muted-foreground",
  reviewing: "bg-sky-500/15 text-sky-800 dark:text-sky-300",
  shortlisted: "bg-violet-500/15 text-violet-800 dark:text-violet-300",
  interviewing: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  offer: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  not_selected: "bg-muted text-muted-foreground",
  withdrawn: "bg-muted text-muted-foreground",
};

/** Self-tracked stages for jobs applied to on the company's own site (saved_jobs.stage). */
export const STAGES = ["saved", "applied", "interviewing", "offer", "rejected"] as const;
export type Stage = (typeof STAGES)[number];
export const isStage = (s: unknown): s is Stage => STAGES.includes(s as Stage);
export const STAGE_LABELS: Record<Stage, string> = { saved: "Saved", applied: "Applied", interviewing: "Interviewing", offer: "Offer", rejected: "Not selected" };
export const STAGE_TONE: Record<Stage, string> = {
  saved: "bg-muted text-muted-foreground",
  applied: "bg-sky-500/15 text-sky-800 dark:text-sky-300",
  interviewing: STATUS_TONE.interviewing,
  offer: STATUS_TONE.offer,
  rejected: "bg-muted text-muted-foreground",
};
