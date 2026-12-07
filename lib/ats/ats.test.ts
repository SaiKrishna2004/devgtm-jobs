import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { payFromRanges, unescapeHtml } from "./greenhouse";
import { mapLever, type LeverJob } from "./lever";

test("greenhouse pay_input_ranges (shape from a live GitLab response)", () => {
  const ranges = [{ min_cents: 5900000, max_cents: 8400000, currency_type: "USD", title: "United States Salary Range", blurb: "<p>x</p>" }];
  assert.deepEqual(payFromRanges(ranges), { min: 59000, max: 84000, currency: "USD", period: "year", basis: null });
  assert.equal(payFromRanges([]), null);
  assert.equal(payFromRanges(undefined), null);
});

test("greenhouse content is unescaped once", () => {
  assert.equal(unescapeHtml("&lt;p&gt;R&amp;D &quot;x&quot;&lt;/p&gt;"), '<p>R&D "x"</p>');
});

test("lever mapper on a real Sysdig posting", () => {
  const posts = JSON.parse(readFileSync(new URL("./fixtures/lever-sysdig.json", import.meta.url), "utf8")) as LeverJob[];
  const [job] = mapLever(posts);
  assert.ok(job.external_id.length > 10);
  assert.match(job.title, /Account Executive/);
  assert.match(job.apply_url ?? "", /^https:\/\/jobs\.lever\.co\/sysdig\//);
  assert.ok(job.description_html.length > 100);
  assert.ok(job.posted_at && !Number.isNaN(Date.parse(job.posted_at)));
});
