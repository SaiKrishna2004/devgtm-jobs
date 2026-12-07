import assert from "node:assert/strict";
import { test } from "node:test";
import { href } from "./url";
import { parseFilters } from "./jobs";

test("hostile query values are dropped or capped, never trusted", () => {
  const f = parseFilters({
    minpay: "999999", basis: "x';--", level: "<script>,entry,../..", years: ["6plus", "9-9"],
    country: "A".repeat(500) + "," + Array.from({ length: 50 }, (_, i) => `C${i}`).join(","), sort: "\u0000", nopay: "yes", posted: "forever",
  });
  assert.equal(f.minpay, 0);
  assert.equal(f.basis, "");
  assert.deepEqual(f.level, ["entry"]);
  assert.deepEqual(f.years, ["6plus"]);
  assert.equal(f.country.length, 0); // unknown names are dropped
  assert.deepEqual(parseFilters({ country: "Germany,Atlantis,Anywhere" }).country, ["Germany", "Anywhere"]);
  assert.equal(f.sort, "newest");
  assert.equal(f.nopay, false);
  assert.equal(f.posted, "");
});

test("list and string caps hold even for VALID values (this fails if the caps are removed)", () => {
  const names = ["United States", "Germany", "United Kingdom", "Canada", "France", "Ireland", "Netherlands", "Spain", "Portugal", "Italy", "Sweden", "Denmark", "Norway", "Finland", "Poland", "Austria", "Switzerland", "Israel", "India", "Japan"];
  const many = parseFilters({ country: names.join(",") });
  assert.equal(many.country.length, 12);
  assert.deepEqual(many.country, names.slice(0, 12));
  // Repeats collapse, so 60 copies of one name are one entry.
  assert.deepEqual(parseFilters({ country: Array(60).fill("United States").join(",") }).country, ["United States"]);
  // The per-value cap: family has no allowlist, so a long value shows the 60-character limit directly.
  const long = parseFilters({ family: "s".repeat(500) });
  assert.equal(long.family.length, 1);
  assert.equal(long.family[0].length, 60);
  // A repeated param works too and is capped the same way.
  assert.equal(parseFilters({ country: names }).country.length, 12);
});

test("filters round-trip through the URL; nopay only counts while a pay filter is on", () => {
  const f = parseFilters({ country: "United States,Germany", level: "senior", years: "3-5", minpay: "150", basis: "base", nopay: "1" });
  const u = new URL("http://x" + href(f));
  const g = parseFilters(Object.fromEntries(u.searchParams));
  assert.deepEqual(g, f);
  assert.equal(href({ ...f, minpay: 0, basis: "" }).includes("nopay"), false);
});
