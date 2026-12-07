import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { ANYWHERE, KNOWN_COUNTRIES, parseCountries } from "./countries";

// Real location strings from the live board (7 Dec 2026), incl. Cloudflare's.
const cases: [string, string[]][] = [
  ["Remote - US", ["United States"]],
  ["Remote (US)", ["United States"]],
  ["United States (Remote)", ["United States"]],
  ["San Francisco", ["United States"]],
  ["New York, NY", ["United States"]],
  ["Boston, Massachusetts, USA", ["United States"]],
  ["Atlanta, GA; Miami, FL", ["United States"]],
  ["Austin, US; Miami, US; US", ["United States"]],
  ["Hybrid - San Francisco, New York City, Austin", ["United States"]],
  ["Illinois, USA, Remote; Iowa, USA, Remote", ["United States"]],
  ["Georgia - Remote; Tennessee - Remote", ["United States"]],
  ["Washington DC, US", ["United States"]],
  ["Remote, San Francisco, CA, US", ["United States"]],
  ["London", ["United Kingdom"]],
  ["London, England, United Kingdom; Remote - EMEA", ["United Kingdom"]],
  ["Ireland; London, England, United Kingdom", ["Ireland", "United Kingdom"]],
  ["Amsterdam, The Netherlands; Dublin, Ireland", ["Netherlands", "Ireland"]],
  ["Lisbon, Portugal; London, UK; Sweden", ["Portugal", "United Kingdom", "Sweden"]],
  ["Toronto, ON", ["Canada"]],
  ["Ontario, Canada; Toronto, Canada", ["Canada"]],
  ["Remote, Canada; Remote, India; Remote, United States", ["Canada", "India", "United States"]],
  ["US / Canada", ["United States", "Canada"]],
  ["Canada / US / Europe", ["Canada", "United States"]],
  ["Tokyo, Japan", ["Japan"]],
  ["Dubai, United Arab Emirates; Riyadh, Saudi Arabia", ["United Arab Emirates", "Saudi Arabia"]],
  ["Remote, KSA; Remote, UAE", ["Saudi Arabia", "United Arab Emirates"]],
  ["Bengaluru, Karnataka", ["India"]],
  ["Sao Paulo, Brazil", ["Brazil"]],
  ["Mexico City", ["Mexico"]],
  ["Remote Mexico", ["Mexico"]],
  ["Seoul, South Korea", ["South Korea"]],
  ["Singapore, Singapore", ["Singapore"]],
  ["SF | Boston", ["United States"]],
  ["San Francisco HQ; Toronto Hub", ["United States", "Canada"]],
  ["Western US", ["United States"]],
  ["New Mexico", ["United States"]],
  ["Remote - International", [ANYWHERE]],
  ["Remote, Global", [ANYWHERE]],
  ["Anywhere", [ANYWHERE]],
  ["remote", [ANYWHERE]],
  // Regions are not countries, and unknown places add nothing.
  ["Remote, EMEA", []],
  ["Remote - APAC", []],
  ["North America", []],
  ["Europe - Remote; United States - Remote", ["United States"]],
  ["Central region ", []],
  ["In-Office", []],
  ["Hybrid/Remote", []],
  ["Distributed", []],
];
for (const [loc, want] of cases) test(`countries: ${loc}`, () => assert.deepEqual(parseCountries(loc), want));

test("empty and null give nothing", () => {
  assert.deepEqual(parseCountries(null), []);
  assert.deepEqual(parseCountries(""), []);
});

test("migration 0019 lists exactly the countries the feed filter knows (minus Anywhere)", () => {
  const sql = readFileSync("supabase/migrations/0019_profile_country.sql", "utf8");
  const check = sql.slice(sql.indexOf("profiles_country_known"));
  const inDb = [...check.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
  const inApp = [...KNOWN_COUNTRIES].filter((c) => c !== ANYWHERE).sort();
  assert.deepEqual(inDb, inApp, "update the profiles_country_known list in a new migration when lib/countries.ts gains a country");
});
