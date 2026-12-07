import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, locationSummary, splitLocations } from "./format";

test("splits semicolon-separated ATS locations and dedupes", () => {
  const l = splitLocations("Illinois, USA, Remote; Iowa, USA, Remote; illinois, usa, remote ; Texas, USA");
  assert.deepEqual(l, ["Illinois, USA", "Iowa, USA", "Texas, USA"]);
  assert.equal(locationSummary(l), "Illinois, USA +2 more");
});

test("bare workplace words are not locations", () => {
  assert.deepEqual(splitLocations("Hybrid"), []);
  assert.deepEqual(splitLocations("Remote"), []);
  assert.deepEqual(splitLocations("Remote; London, UK"), ["London, UK"]);
  assert.deepEqual(splitLocations(null), []);
});

test("ago floors, so 47h is 1d (never '2d' while still inside the 48h New window)", () => {
  assert.equal(ago(new Date(Date.now() - 47 * 3600e3).toISOString()), "1d ago");
  assert.equal(ago(new Date(Date.now() - 50 * 3600e3).toISOString()), "2d ago");
});

test("an empty location is never shown empty", () => {
  assert.equal(locationSummary([]), "Location not listed");
  assert.equal(locationSummary(splitLocations(null)), "Location not listed");
  assert.equal(locationSummary(splitLocations("Distributed")), "Distributed");
});

test("compactCount for GitHub stars", async () => {
  const { compactCount } = await import("./format");
  assert.equal(compactCount(48123), "48k");
  assert.equal(compactCount(4812), "4.8k");
  assert.equal(compactCount(4000), "4k");
  assert.equal(compactCount(812), "812");
});

test("payParts: the native figure is exact, only the USD conversion is approximate", async () => {
  const { payParts } = await import("./format");
  const eur = payParts({ salary_min: 144000, salary_max: 198000, salary_currency: "EUR", salary_period: "year", salary_basis: "base", pay_usd: 213800, pay_converted: true })!;
  assert.equal(eur.text, "€144k–€198k");
  assert.ok(!eur.text.includes("≈"));
  assert.equal(eur.basis, "base");
  assert.equal(eur.usd, "≈ $214k");
  assert.match(eur.tooltip!, /approx/);
  assert.match(eur.tooltip!, /EUR figure is exact/);
  const gbp = payParts({ salary_min: 96000, salary_max: 132000, salary_currency: "GBP", salary_period: "year", salary_basis: "ote", pay_usd: 171000, pay_converted: true })!;
  assert.equal(gbp.text, "£96k–£132k");
  assert.equal(gbp.basis, "OTE");
  const usd = payParts({ salary_min: 150000, salary_max: 180000, salary_currency: "USD", salary_period: "year", salary_basis: null, pay_usd: 180000, pay_converted: false })!;
  assert.equal(usd.text, "$150k–$180k");
  assert.equal(usd.usd, null);
  assert.equal(usd.tooltip, null);
  assert.equal(payParts({ salary_min: null, salary_max: null, salary_currency: null, salary_period: null }), null);
});

// Real live titles (7 Dec 2026) -> what people see.
const titles: [string, string][] = [
  ["Enterprise Account Executive, Growth | Remote | Netherlands", "Enterprise Account Executive, Growth"],
  ["Analyst Relations Manager | United States | Remote", "Analyst Relations Manager"],
  ["Commercial  Solutions Engineer | UK | Remote ", "Commercial Solutions Engineer"],
  [" Enterprise Account Executive, Acquisition | DMV | Remote", "Enterprise Account Executive, Acquisition"],
  ["Enterprise Account Executive, Acquisition | Tokyo, Japan", "Enterprise Account Executive, Acquisition"],
  ["Future Sales Openings: Account Executive, US |Remote| ", "Future Sales Openings: Account Executive, US"],
  ["Manager, Solutions Engineering | NorBen | Remote", "Manager, Solutions Engineering"],
  ["Regional Marketing Associate | East or Central US | Remote", "Regional Marketing Associate"],
  ["Senior Commercial Account Executive, Acquisition | CA | Remote ", "Senior Commercial Account Executive, Acquisition"],
  ["Senior Product Marketing Manager  | Germany | Remote", "Senior Product Marketing Manager"],
  ["Senior Solutions Engineer | East Coast/Central - Remote", "Senior Solutions Engineer"],
  ["Senior Solutions Engineer, Acquisition | Mid Atlantic or Southeast | Remote", "Senior Solutions Engineer, Acquisition"],
  ["Strategic Channel Manager | Remote | West Coast US", "Strategic Channel Manager"],
  ["Strategic Account Executive, Growth | Bay Area | Remote |", "Strategic Account Executive, Growth"],
  ["Senior Enterprise Account Executive, Acquisition | Bengaluru, India", "Senior Enterprise Account Executive, Acquisition"],
  // Not a place: stays. No pipe: untouched.
  ["Account Executive | Enterprise | Remote", "Account Executive | Enterprise"],
  ["Customer Success Manager", "Customer Success Manager"],
  ["Enterprise Account Executive - NYC", "Enterprise Account Executive - NYC"],
];
for (const [raw, shown] of titles) {
  test(`displayTitle: ${raw.trim()}`, async () => {
    const { displayTitle } = await import("./format");
    assert.equal(displayTitle(raw), shown);
  });
}
test("displayTitle never returns an empty title", async () => {
  const { displayTitle } = await import("./format");
  assert.equal(displayTitle("Remote | Germany"), "Remote | Germany");
});

import { possessive } from "./format";
test("possessive: names ending in s take only an apostrophe", () => {
  assert.equal(possessive("Grafana Labs"), "Grafana Labs'");
  assert.equal(possessive("Vercel"), "Vercel's");
  assert.equal(possessive("Cloudflare"), "Cloudflare's");
});
