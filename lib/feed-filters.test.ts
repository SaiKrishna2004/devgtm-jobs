import assert from "node:assert/strict";
import { test } from "node:test";
import { classifySeniority } from "./classify";
import { approxNote, levelOf, parseBasis, parseMinPay, passesPay, yearsBucket } from "./feed-filters";
import { parseFrankfurter, ratesFromRows, toAnnualUsd } from "./fx";

// Real live titles -> stored seniority -> Level filter.
const titles: [string, string][] = [
  ["Sales Development Representative", "entry"],
  ["BDR, EMEA", "entry"],
  ["Senior Sales Development Representative", "senior"],
  ["Associate Customer Success Manager", "entry"],
  ["Junior SDR", "entry"],
  ["Account Executive, Commercial Growth", "mid"],
  ["Senior Sales Engineer", "senior"],
  ["Staff Developer Relations Engineer", "senior"],
  ["Principal Solutions Architect", "senior"],
  ["Customer Success Manager", "mid"],
  ["Manager, Sales Development", "mid"],
  ["Senior Manager, Product Solutions Architecture", "senior"],
  ["Director, Sales Operations", "leadership"],
  ["Head of Developer Relations", "leadership"],
  ["VP, Communications", "leadership"],
  ["Senior Director, Global Field Operations", "leadership"],
  ["Regional Vice President, Enterprise Sales", "leadership"],
];
for (const [title, level] of titles) test(`level: ${title}`, () => assert.equal(levelOf(classifySeniority(title)), level));

test("levelOf maps the stored values", () => {
  assert.equal(levelOf("lead"), "senior");
  assert.equal(levelOf("exec"), "leadership");
  assert.equal(levelOf(null), null);
});

test("years buckets", () => {
  assert.equal(yearsBucket(0), "0-2");
  assert.equal(yearsBucket(2), "0-2");
  assert.equal(yearsBucket(3), "3-5");
  assert.equal(yearsBucket(5), "3-5");
  assert.equal(yearsBucket(6), "6plus");
  assert.equal(yearsBucket(null), null);
});

test("URL values are allowlisted", () => {
  assert.equal(parseMinPay("150"), 150);
  assert.equal(parseMinPay("149"), 0);
  assert.equal(parseMinPay("1e9"), 0);
  assert.equal(parseMinPay("100; drop table jobs"), 100); // parseInt keeps only the leading number, and only presets pass
  assert.equal(parseBasis("ote"), "ote");
  assert.equal(parseBasis("anything"), "");
});

test("pay filter: threshold, basis, and jobs with no pay", () => {
  const f = { minpay: 100, basis: "" as const, nopay: false };
  assert.equal(passesPay({ pay_usd: 120000, salary_basis: "base" }, f), true);
  assert.equal(passesPay({ pay_usd: 99000, salary_basis: "base" }, f), false);
  assert.equal(passesPay({ pay_usd: null, salary_basis: null }, f), false); // hidden while the filter is on
  assert.equal(passesPay({ pay_usd: null, salary_basis: null }, { ...f, nopay: true }), true); // "show them"
  assert.equal(passesPay({ pay_usd: 150000, salary_basis: "ote" }, { ...f, basis: "base" }), false);
  assert.equal(passesPay({ pay_usd: 150000, salary_basis: null }, { ...f, basis: "base" }), false); // unlabelled shows under Either only
  assert.equal(passesPay({ pay_usd: 150000, salary_basis: null }, f), true);
  assert.equal(passesPay({ pay_usd: null, salary_basis: null }, { minpay: 0, basis: "", nopay: false }), true); // no filter, no change
});

// Shape of a real frankfurter.app response (units per 1 USD).
const live = { amount: 1, base: "USD", date: "2026-12-04", rates: { AUD: 1.5225, CAD: 1.4269, CHF: 0.8539, EUR: 0.92584, GBP: 0.77227, INR: 92.98, JPY: 161.05 } };
test("FX: frankfurter response becomes USD-per-unit rows; bad bodies are rejected", () => {
  const r = parseFrankfurter(live)!;
  assert.equal(r.date, "2026-12-04");
  const gbp = r.rows.find((x) => x.currency === "GBP")!.usd_per;
  assert.ok(Math.abs(gbp - 1 / 0.77227) < 1e-9);
  assert.equal(parseFrankfurter({ date: "yesterday", rates: live.rates }), null);
  assert.equal(parseFrankfurter({ date: "2026-12-04", rates: { EUR: 0 } }), null);
  assert.equal(parseFrankfurter(null), null);
});
test("FX: a GBP salary converts to USD, a missing rate gives no figure", () => {
  const rates = ratesFromRows(parseFrankfurter(live)!.rows);
  const usd = toAnnualUsd({ min: 98000, max: 132000, currency: "GBP", period: "year" }, rates)!;
  assert.ok(usd > 170000 && usd < 175000, String(usd)); // 132k / 0.77227
  assert.equal(toAnnualUsd({ min: 1, max: 2, currency: "XXX", period: "year" }, rates), null);
  assert.equal(toAnnualUsd({ min: 40, max: 55, currency: "USD", period: "hour" }, rates), 55 * 2080);
  assert.match(approxNote(171000), /approx/);
});
