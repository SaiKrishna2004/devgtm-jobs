type Row = Record<string, unknown>;

/** Defence in depth: keep only rows whose owner column is this user, even though RLS and the query already say so. */
export const onlyMine = (rows: Row[] | null | undefined, ownerKey: string, uid: string): Row[] =>
  (rows ?? []).filter((r) => r[ownerKey] === uid);

export type ExportInput = {
  uid: string;
  email: string;
  profile: Row | null;
  applications: Row[] | null;     // roles applied to inside DevGTM Jobs (applicant_user_id)
  tracked: Row[] | null;          // roles saved or tracked (my_applications / my_saved_jobs)
  savedJobs: Row[] | null;
  savedSearches: Row[] | null;
  postedJobs: Row[] | null;       // roles this user posted (posted_by)
};

/**
 * Everything we hold about one person, as plain JSON. Only their own rows: other people's applications to the roles they posted,
 * and anyone else's data, are never included. Internal ids and the storage path of resume files are left out.
 */
export function buildExport(i: ExportInput) {
  const strip = (r: Row, drop: string[]) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.includes(k)));
  const profile = i.profile && i.profile.id === i.uid ? strip(i.profile, ["id", "role", "default_resume_path"]) : null;
  return {
    exported_at: new Date().toISOString(),
    note: "Your own data on DevGTM Jobs. Applications you sent stay with the employer until they are deleted automatically after 180 days.",
    account: { email: i.email },
    profile: profile ? { ...profile, has_default_resume: !!i.profile?.default_resume_path } : null,
    applications_sent_here: onlyMine(i.applications, "applicant_user_id", i.uid).map((r) => strip(r, ["applicant_user_id", "resume_path"])),
    saved_and_tracked_jobs: (i.tracked ?? []),
    saved_jobs: onlyMine(i.savedJobs, "user_id", i.uid).map((r) => strip(r, ["user_id"])),
    saved_searches: onlyMine(i.savedSearches, "user_id", i.uid).map((r) => strip(r, ["user_id"])),
    roles_you_posted: onlyMine(i.postedJobs, "posted_by", i.uid).map((r) => strip(r, ["posted_by"])),
  };
}
