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
  assert.deepEqual(f.country, []); // unknown names are dropped
  assert.deepEqual(parseFilters({ country: "Germany,Atlantis,Anywhere" }).country, ["Germany", "Anywhere"]);
  assert.equal(f.sort, "newest");
  assert.equal(f.nopay, false);
  assert.equal(f.posted, "");
});

test("filters round-trip through the URL; nopay only counts while a pay filter is on", () => {
  const f = parseFilters({ country: "United States,Germany", level: "senior", years: "3-5", minpay: "150", basis: "base", nopay: "1" });
  const u = new URL("http://x" + href(f));
  const g = parseFilters(Object.fromEntries(u.searchParams));
  assert.deepEqual(g, f);
  assert.equal(href({ ...f, minpay: 0, basis: "" }).includes("nopay"), false);
});
