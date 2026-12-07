import assert from "node:assert/strict";
import { test } from "node:test";
import { extractSalary } from "./facts";
import { ashbySalary } from "./ats/ashby";
import { ghLocation, payFromRanges } from "./ats/greenhouse";
import { judgePay, samePay, vetPay } from "./pay";

// Real Ashby payloads (fetched 7 Dec 2026, includeCompensation=true), trimmed to the compensation block.
const liveKitLondon = {
  compensationTierSummary: "£98K – £132K • Offers Equity • 70/30 Split",
  summaryComponents: [{ compensationType: "EquityPercentage", interval: "NONE", currencyCode: null, minValue: null, maxValue: null }, { compensationType: "Salary", interval: "1 YEAR", currencyCode: "GBP", minValue: 98000, maxValue: 132000 }],
  compensationTiers: [{ tierSummary: "OTE £98K – £132K • Offers Equity • 70/30 Split", components: [{ summary: "OTE £98K – £132K", compensationType: "Salary", interval: "1 YEAR", currencyCode: "GBP", minValue: 98000, maxValue: 132000 }] }],
};
const langChainLondon = {
  compensationTierSummary: "£110K • Offers Equity • Offers Commission",
  summaryComponents: [{ compensationType: "Salary", interval: "1 YEAR", currencyCode: "GBP", minValue: 110000, maxValue: 110000 }],
  compensationTiers: [{ tierSummary: "£110K • Offers Equity • Offers Commission", components: [{ summary: "Offers Commission", compensationType: "Commission", interval: "1 YEAR", currencyCode: "GBP", minValue: null, maxValue: null }, { summary: "£110K", compensationType: "Salary", interval: "1 YEAR", currencyCode: "GBP", minValue: 110000, maxValue: 110000 }] }],
};
const temporalSF = {
  compensationTierSummary: "$80K – $85K • Offers Equity • $80K – $85K Commission",
  summaryComponents: [{ compensationType: "Salary", interval: "1 YEAR", currencyCode: "USD", minValue: 80000, maxValue: 85000 }],
  compensationTiers: [{ tierSummary: "Base Salary $80K – $85K • Offers Equity • $80K – $85K Commission", components: [{ summary: "$80K – $85K Commission", compensationType: "Commission", interval: "1 YEAR", currencyCode: "USD", minValue: 80000, maxValue: 85000 }, { summary: "Base Salary $80K – $85K", compensationType: "Salary", interval: "1 YEAR", currencyCode: "USD", minValue: 80000, maxValue: 85000 }] }],
};
const openRouterDevRel = {
  compensationTierSummary: "$200 – $240 • Offers Equity",
  summaryComponents: [{ compensationType: "Salary", interval: "1 YEAR", currencyCode: "USD", minValue: 200, maxValue: 240 }],
  compensationTiers: [{ tierSummary: "$200 – $240 • Offers Equity", components: [{ summary: "$200 – $240", compensationType: "Salary", interval: "1 YEAR", currencyCode: "USD", minValue: 200, maxValue: 240 }] }],
};
const exaIndia = {
  compensationTierSummary: "$55K – $150K • Offers Equity",
  summaryComponents: [{ compensationType: "Salary", interval: "1 YEAR", currencyCode: "USD", minValue: 55000, maxValue: 150000 }],
  compensationTiers: [{ tierSummary: "OTE $55K – $150K • Offers Equity", components: [{ summary: "OTE $55K – $150K", compensationType: "Salary", interval: "1 YEAR", currencyCode: "USD", minValue: 55000, maxValue: 150000 }] }],
};

test("LiveKit SDR London: GBP is right and it is OTE, so it is kept and marked OTE", () => {
  assert.deepEqual(ashbySalary(liveKitLondon), { min: 98000, max: 132000, currency: "GBP", period: "year", basis: "ote" });
});
test("LangChain SDR London: commission is offered and the figure is not labelled base, so no salary", () => {
  assert.equal(ashbySalary(langChainLondon), null);
});
test("Temporal AE: the figure is labelled Base Salary, so it is kept and marked base", () => {
  assert.deepEqual(ashbySalary(temporalSF), { min: 80000, max: 85000, currency: "USD", period: "year", basis: "base" });
});
test("OpenRouter: '$200 - $240' a year is not a salary; we do not guess the missing k", () => {
  assert.equal(ashbySalary(openRouterDevRel), null);
});
test("Exa India: OTE, kept and marked OTE", () => {
  assert.equal(ashbySalary(exaIndia)?.basis, "ote");
  assert.equal(ashbySalary(exaIndia)?.max, 150000);
});

test("n8n Renewals Specialist: a customer's ARR in the description is not pay", () => {
  const text = "You will own a high-volume portfolio of Enterprise customers, typically €20k–50k ARR , with around 60 renewals per quarter.";
  assert.equal(extractSalary(text), null);
});
test("text pay needs pay words and is never OTE", () => {
  assert.deepEqual(extractSalary("The base salary range for this role is $150,000 - $200,000 per year."), { min: 150000, max: 200000, currency: "USD", period: "year", basis: "base" });
  assert.equal(extractSalary("Our team of £70,000 to £90,000 users"), null);
  assert.deepEqual(extractSalary("Range $140K–$180K OTE"), { min: 140000, max: 180000, currency: "USD", period: "year", basis: "ote" });
  assert.equal(extractSalary("OTE range is between $282,440 and 353,050 USD/year")?.basis, "ote");
});
test("a bare $ in a country with its own dollar is ambiguous: no salary", () => {
  assert.equal(extractSalary("Base salary $120,000 - $150,000 per year", "Toronto, Canada"), null);
  assert.deepEqual(extractSalary("Base salary USD 120,000 - 150,000 per year".replace("USD ", "$"), "Austin, TX")?.currency, "USD");
});

test("an unlabelled figure with no commission has no basis (shown with no label)", () => {
  assert.equal(vetPay({ min: 90000, max: 110000, currency: "USD", period: "year" })?.basis, null);
});
test("vetPay: period bounds, currency code, 3x rule", () => {
  assert.equal(vetPay({ min: 200, max: 240, currency: "USD", period: "year" }), null);
  assert.equal(vetPay({ min: 90000, max: 100000, currency: "$", period: "year" }), null);
  assert.equal(vetPay({ min: 40000, max: 200000, currency: "USD", period: "year" }), null);
  assert.deepEqual(vetPay({ min: 40, max: 55, currency: "USD", period: "hour", basis: null }), { min: 40, max: 55, currency: "USD", period: "hour", basis: null });
  assert.equal(vetPay({ min: 4, max: 5, currency: "USD", period: "hour" }), null);
});
test("samePay: within 10% on both ends, same currency", () => {
  const a = { min: 100000, max: 120000, currency: "USD", period: "year" as const };
  assert.equal(samePay(a, { ...a, min: 105000 }), true);
  assert.equal(samePay(a, { ...a, currency: "GBP" }), false);
  assert.equal(samePay(a, { ...a, max: 160000 }), false);
  // base vs OTE is not a disagreement
  assert.equal(samePay({ ...a, basis: "base" }, { ...a, min: 200000, max: 240000, basis: "ote" }), true);
});

test("Greenhouse pay ranges: mixed currencies are ambiguous, same currency spans the tiers", () => {
  assert.equal(payFromRanges([{ min_cents: 9000000, max_cents: 12000000, currency_type: "USD" }, { min_cents: 7000000, max_cents: 9000000, currency_type: "GBP" }]), null);
  assert.deepEqual(payFromRanges([{ min_cents: 9000000, max_cents: 12000000, currency_type: "USD" }, { min_cents: 8000000, max_cents: 10000000, currency_type: "USD" }]), { min: 80000, max: 120000, currency: "USD", period: "year", basis: null });
  // Datadog SDR Boston (real): one figure, kept.
  assert.deepEqual(payFromRanges([{ min_cents: 5000000, max_cents: 5000000, currency_type: "USD", title: "The reasonably estimated yearly salary for this role at Datadog is:", blurb: "<p>may include variable compensation</p>" }]), { min: 50000, max: 50000, currency: "USD", period: "year", basis: null });
});

// Real Cloudflare Greenhouse postings (fetched 7 Dec 2026).
test("Cloudflare 'Distributed': the real places come from Job Posting Location, then offices", () => {
  const withMeta = { location: { name: "Distributed" }, offices: [{ name: "Atlanta, GA", location: null, child_ids: [] }, { name: "Miami, FL", location: "Florida, United States", child_ids: [] }], metadata: [{ name: "Job Posting Location", value: ["Atlanta, GA", "Miami, FL"] }] };
  assert.deepEqual(ghLocation(withMeta), { location: "Atlanta, GA; Miami, FL", hint: "Distributed" });
  const officesOnly = { location: { name: "Distributed" }, offices: [{ name: "Toronto, ON", location: "Toronto, Ontario, Canada", child_ids: [] }], metadata: [] };
  assert.deepEqual(ghLocation(officesOnly), { location: "Toronto, ON", hint: "Distributed" });
  const regionOnly = { location: { name: "Distributed" }, offices: [{ name: "AMER", location: "United States", child_ids: [1, 2] }], metadata: [{ name: "Job Posting Location", value: ["Madison, WI"] }] };
  assert.equal(ghLocation(regionOnly).location, "Madison, WI");
});
test("a named location is kept; 'Distributed; Hybrid' keeps its hint; nothing known is null, never empty", () => {
  assert.deepEqual(ghLocation({ location: { name: "London, UK" }, offices: [], metadata: [] }), { location: "London, UK", hint: null });
  assert.equal(ghLocation({ location: { name: "Distributed; Hybrid" }, offices: [], metadata: [] }).hint, "Distributed; Hybrid");
  assert.equal(ghLocation({ location: { name: "" }, offices: [], metadata: [] }).location, null);
  assert.equal(ghLocation({}).location, null);
});

test("a single odd figure is a placeholder and is hidden; a round single figure and a real range are kept", () => {
  assert.equal(judgePay({ min: 50003, max: 50003, currency: "USD", period: "year" }).pay, null);
  assert.equal(judgePay({ min: 50003, max: 50003, currency: "USD", period: "year" }).why, "placeholder_amount");
  assert.ok(judgePay({ min: 150000, max: 150000, currency: "USD", period: "year" }).pay);
  assert.ok(judgePay({ min: 61920, max: 66000, currency: "USD", period: "year" }).pay);
});
