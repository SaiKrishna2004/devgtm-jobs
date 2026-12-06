import { test } from "node:test";
import assert from "node:assert/strict";
import { annualUsd, parsePosted, parseSort, sortByCompany, sortBySalary, withinPosted } from "./feed-sort";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3600e3).toISOString();
const job = (id: string, company: string, over: Record<string, unknown> = {}) => ({
  id, company: { name: company }, posted_at: hoursAgo(5), first_seen_at: hoursAgo(500),
  salary_min: null, salary_max: null, salary_currency: null, salary_period: null, ...over,
});

test("posted within: 24h, 7d, 30d, any", () => {
  const d = (h: number) => ({ posted_at: hoursAgo(h), first_seen_at: hoursAgo(h) });
  assert.equal(withinPosted(d(23), "24h", NOW), true);
  assert.equal(withinPosted(d(25), "24h", NOW), false);
  assert.equal(withinPosted(d(24 * 6), "7d", NOW), true);
  assert.equal(withinPosted(d(24 * 8), "7d", NOW), false);
  assert.equal(withinPosted(d(24 * 29), "30d", NOW), true);
  assert.equal(withinPosted(d(24 * 31), "30d", NOW), false);
  assert.equal(withinPosted(d(24 * 400), "", NOW), true);
});

test("posted within falls back to first_seen_at when posted_at is missing", () => {
  assert.equal(withinPosted({ posted_at: null, first_seen_at: hoursAgo(3) }, "24h", NOW), true);
  assert.equal(withinPosted({ posted_at: null, first_seen_at: hoursAgo(300) }, "7d", NOW), false);
  // posted_at wins even when first_seen_at is recent (a backfill is not "new")
  assert.equal(withinPosted({ posted_at: hoursAgo(24 * 20), first_seen_at: hoursAgo(1) }, "24h", NOW), false);
});

test("bad ?sort= and ?posted= values fall back to defaults", () => {
  assert.equal(parseSort("nonsense"), "newest");
  assert.equal(parseSort("salary"), "salary");
  assert.equal(parsePosted("1y"), "");
  assert.equal(parsePosted("7d"), "7d");
});

test("annualUsd normalises period and currency, null without salary", () => {
  assert.equal(annualUsd(job("a", "A")), null);
  assert.equal(annualUsd(job("a", "A", { salary_min: 100000, salary_max: 150000, salary_currency: "USD", salary_period: "year" })), 150000);
  assert.equal(annualUsd(job("a", "A", { salary_min: 10000, salary_currency: "USD", salary_period: "month" })), 120000);
  assert.ok((annualUsd(job("a", "A", { salary_max: 5_000_000, salary_currency: "INR", salary_period: "year" })) ?? 0) < 100000);
});

test("highest salary: best first, jobs without salary last", () => {
  const usd = (n: number) => ({ salary_max: n, salary_currency: "USD", salary_period: "year" });
  const out = sortBySalary([
    job("none-new", "N", { posted_at: hoursAgo(1) }),
    job("low", "L", usd(80000)),
    job("none-old", "O", { posted_at: hoursAgo(90) }),
    job("high", "H", usd(220000)),
    job("monthly", "M", { salary_max: 12000, salary_currency: "USD", salary_period: "month" }), // 144k a year
  ]).map((j) => j.id);
  assert.deepEqual(out, ["high", "monthly", "low", "none-new", "none-old"]);
});

test("company A-Z, newest first inside a company", () => {
  const out = sortByCompany([
    job("z1", "Zed"), job("a-old", "acme", { posted_at: hoursAgo(50) }), job("a-new", "Acme", { posted_at: hoursAgo(2) }), job("m1", "Mongo"),
  ]).map((j) => j.id);
  assert.deepEqual(out, ["a-new", "a-old", "m1", "z1"]);
});

test("sorting does not mutate its input", () => {
  const input = [job("b", "B"), job("a", "A")];
  sortByCompany(input);
  assert.equal(input[0].id, "b");
});
