import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mapRecruitee, type RecruiteeOffer } from "./recruitee";
import { mapSmartRecruiters, type SrDetail, type SrListItem } from "./smartrecruiters";
import { ALLOWED_HOSTS, fetchJson, isAllowedHost } from "./http";
import { isAllowedApplyUrl } from "../sanitize";
import { classifyTitle } from "../classify";

const fx = <T>(name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")) as T;

test("recruitee mapper on a real Apideck response", () => {
  const { offers } = fx<{ offers: RecruiteeOffer[] }>("recruitee-apideck.json");
  const jobs = mapRecruitee(offers);
  assert.equal(jobs.length, 3);
  const ae = jobs.find((j) => j.title === "Account Executive")!;
  assert.equal(ae.external_id, "2097075");
  assert.equal(ae.location, "New York, United States");        // not Recruitee's "Remote job" label
  assert.equal(ae.workplace_hint, "Remote");
  assert.equal(ae.posted_at, "2026-10-08T02:33:15Z");
  assert.match(ae.apply_url ?? "", /^https:\/\/jobs\.apideck\.com\//);
  assert.ok(ae.description_html.length > 200);
  assert.equal(jobs.find((j) => j.title === "Customer Success Manager")!.workplace_hint, "Hybrid"); // remote and hybrid both set: hybrid wins
  assert.ok(classifyTitle("Solutions Engineer"));
});

test("recruitee: an unpublished offer is not listed", () => {
  const { offers } = fx<{ offers: RecruiteeOffer[] }>("recruitee-apideck.json");
  assert.equal(mapRecruitee([{ ...offers[0], status: "draft" }]).length, 0);
});

test("smartrecruiters mapper: a list item has no description, a detail has the job ad and the apply link (real Optimizely responses)", () => {
  const list = fx<{ content: SrListItem[] }>("smartrecruiters-optimizely-list.json").content;
  const [item] = mapSmartRecruiters(list[3]);
  assert.equal(item.title, "Principal Solution Architect (Pre-Sales)");
  assert.equal(item.location, "Sydney, NSW, Australia");
  assert.equal(item.workplace_hint, "Hybrid");
  assert.equal(item.posted_at, "2026-12-03T22:28:11.450Z");
  assert.equal(item.description_html, "");
  assert.equal(item.apply_url, null);
  const [d] = mapSmartRecruiters(fx<SrDetail>("smartrecruiters-optimizely-detail.json"));
  assert.equal(d.apply_url, "https://jobs.smartrecruiters.com/Optimizely/744000165735799-value-adoption-advisor");
  assert.match(d.description_html, /<h3>Job Description<\/h3><p>/);
  assert.ok(d.description_html.length > 500);
});

test("hosts: the new ATS hosts are allowed, anything else stays blocked", async () => {
  for (const h of ["api.smartrecruiters.com", "apply.workable.com", "www.workable.com", "apideck.recruitee.com", "x.recruitee.com"]) assert.equal(isAllowedHost(h), true, h);
  for (const h of ["evil.com", "recruitee.com", "evil.com.recruitee.com.evil.com", "a.b.recruitee.com", "recruitee.com.evil.com", "-x.recruitee.com", "x.recruitee.com.", "workable.com", "api.workable.com", "smartrecruiters.com", "localhost", "169.254.169.254", "x.recruiteecom"]) assert.equal(isAllowedHost(h), false, h);
  assert.equal(ALLOWED_HOSTS.has("recruitee.com"), false);
  for (const url of ["https://evil.com/api/offers/", "https://a.b.recruitee.com/api/offers/", "http://x.recruitee.com/api/offers/", "https://recruitee.com.evil.com/", "https://169.254.169.254/latest/meta-data"])
    await assert.rejects(fetchJson(url), /blocked host/, url);
});

test("apply links: the new ATS hosts count as the company's board, a lookalike does not", () => {
  assert.equal(isAllowedApplyUrl("https://jobs.smartrecruiters.com/Optimizely/744000165735799-x", "optimizely.com"), true);
  assert.equal(isAllowedApplyUrl("https://apply.workable.com/acme/j/ABC123/", "acme.dev"), true);
  assert.equal(isAllowedApplyUrl("https://acme.recruitee.com/o/account-executive", "acme.dev"), true);
  assert.equal(isAllowedApplyUrl("https://evil.com/jobs.smartrecruiters.com", "acme.dev"), false);
  assert.equal(isAllowedApplyUrl("https://smartrecruiters.com.evil.com/x", "acme.dev"), false);
  assert.equal(isAllowedApplyUrl("http://jobs.smartrecruiters.com/Optimizely/1", "optimizely.com"), false);
});

import { recruiteeIdentity, smartRecruitersIdentity } from "./identity";

test("identity: Apideck's real Recruitee board is Apideck, but the 'prisma' board is a Dutch care provider, not Prisma the toolkit", () => {
  const apideck = fx<{ offers: { company_name?: string; careers_url?: string }[] }>("recruitee-apideck.json").offers;
  assert.equal(recruiteeIdentity(apideck, "Apideck", "apideck.com").ok, true);
  const prismaNl = fx<{ offers: { company_name?: string; careers_url?: string }[] }>("recruitee-prisma-nl.json").offers;
  const r = recruiteeIdentity(prismaNl, "Prisma", "prisma.io");
  assert.equal(r.nameOk, true);          // the name alone would have admitted it
  assert.equal(r.ok, false);             // its job links point at its own site, not prisma.io
  assert.match(r.note, /expected Prisma \/ prisma\.io/);
  assert.equal(recruiteeIdentity([], "Apideck", "apideck.com").ok, false);
});

test("identity: SmartRecruiters needs postings that name the company; an empty answer is not an identity", () => {
  const list = fx<{ content: { company?: { name?: string } }[] }>("smartrecruiters-optimizely-list.json").content;
  assert.equal(smartRecruitersIdentity(list, "Optimizely").ok, true);
  assert.equal(smartRecruitersIdentity(list, "Datadog").ok, false);
  assert.equal(smartRecruitersIdentity([], "Optimizely").ok, false);
});
