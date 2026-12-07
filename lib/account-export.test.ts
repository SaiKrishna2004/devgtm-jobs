import assert from "node:assert/strict";
import { test } from "node:test";
import { buildExport, onlyMine } from "./account-export";

const ME = "11111111-1111-1111-1111-111111111111";
const THEM = "22222222-2222-2222-2222-222222222222";

test("export contains only the user's own rows, even if the query returned others", () => {
  const out = buildExport({
    uid: ME, email: "me@x.com",
    profile: { id: ME, full_name: "Me", role: "admin", default_resume_path: `${ME}/resume.pdf`, headline: "AE" },
    applications: [{ applicant_user_id: ME, name: "Me", job_id: "j1", resume_path: "j1/a.pdf" }, { applicant_user_id: THEM, name: "Them", job_id: "j1" }],
    tracked: [{ job_id: "j9", stage: "applied" }],
    savedJobs: [{ user_id: ME, job_id: "j2" }, { user_id: THEM, job_id: "j3" }],
    savedSearches: [{ user_id: THEM, name: "theirs" }, { user_id: ME, name: "mine" }],
    postedJobs: [{ posted_by: ME, title: "T" }, { posted_by: THEM, title: "Other" }],
  });
  const text = JSON.stringify(out);
  assert.ok(!text.includes("Them") && !text.includes("theirs") && !text.includes("Other") && !text.includes("j3"), "another person's data leaked");
  assert.equal(out.applications_sent_here.length, 1);
  assert.equal(out.saved_jobs.length, 1);
  assert.equal(out.saved_searches.length, 1);
  assert.equal(out.roles_you_posted.length, 1);
});

test("export leaves out internal ids, the role and storage paths, and says whether a default resume exists", () => {
  const out = buildExport({ uid: ME, email: "me@x.com", profile: { id: ME, full_name: "Me", role: "admin", default_resume_path: `${ME}/resume.pdf` }, applications: [{ applicant_user_id: ME, resume_path: "j/a.pdf", name: "Me" }], tracked: [], savedJobs: [], savedSearches: [], postedJobs: [] });
  const text = JSON.stringify(out);
  assert.ok(!text.includes("resume_path") && !text.includes("default_resume_path") && !text.includes('"role"') && !text.includes('"id"'));
  assert.equal(out.profile?.has_default_resume, true);
});

test("export refuses a profile row that is not the user's", () => {
  const out = buildExport({ uid: ME, email: "me@x.com", profile: { id: THEM, full_name: "Them" }, applications: [], tracked: [], savedJobs: [], savedSearches: [], postedJobs: [] });
  assert.equal(out.profile, null);
  assert.ok(!JSON.stringify(out).includes("Them"));
});

test("onlyMine handles empty input", () => {
  assert.deepEqual(onlyMine(null, "user_id", ME), []);
  assert.deepEqual(onlyMine([], "user_id", ME), []);
});
