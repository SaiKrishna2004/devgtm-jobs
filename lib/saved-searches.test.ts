import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFilters } from "./jobs";
import { describeFilters, filtersToJson, isSavable, jsonToFilters, nameSchema, openHref, suggestName } from "./saved-searches";

const f = parseFilters({ family: "sales,devrel", country: "United States,Germany", minpay: "150", basis: "ote", level: "senior", sort: "salary", page: "3", q: "cloud" });

test("a search round-trips through its stored JSON, without the page number", () => {
  const json = filtersToJson(f);
  assert.equal(json.page, undefined);
  assert.deepEqual(jsonToFilters(json), { ...f, page: 1 });
});

test("opening restores the same feed URL", () => {
  const url = new URL("http://x" + openHref(jsonToFilters(filtersToJson(f))!));
  assert.equal(url.searchParams.get("family"), "sales,devrel");
  assert.equal(url.searchParams.get("minpay"), "150");
  assert.equal(url.searchParams.get("sort"), "salary");
  assert.equal(url.searchParams.get("page"), null);
});

test("stored JSON is re-validated by the feed parser: unknown keys and bad values are dropped", () => {
  const g = jsonToFilters({ family: "sales", minpay: "9999999", basis: "'; drop table jobs;--", level: "<script>", evil: "1", __proto__: "x", sort: "../../etc" })!;
  assert.deepEqual(g.family, ["sales"]);
  assert.equal(g.minpay, 0);
  assert.equal(g.basis, "");
  assert.deepEqual(g.level, []);
  assert.equal(g.sort, "newest");
  assert.equal("evil" in g, false);
});

test("anything that is not a flat object of short strings is refused", () => {
  assert.equal(jsonToFilters(null), null);
  assert.equal(jsonToFilters("family=sales"), null);
  assert.equal(jsonToFilters([1, 2]), null);
  assert.equal(jsonToFilters({ family: { $ne: 1 } }), null);
  assert.equal(jsonToFilters({ family: "x".repeat(301) }), null);
  assert.equal(jsonToFilters(Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, "1"]))), null);
});

test("only a real search is savable", () => {
  assert.equal(isSavable(parseFilters({})), false);
  assert.equal(isSavable(parseFilters({ page: "2" })), false);
  assert.equal(isSavable(parseFilters({ sort: "salary" })), true);
  assert.equal(isSavable(parseFilters({ q: "sdr" })), true);
});

test("names: 1 to 60 characters, trimmed", () => {
  assert.equal(nameSchema.safeParse("  EMEA SDR  ").data, "EMEA SDR");
  assert.equal(nameSchema.safeParse("   ").success, false);
  assert.equal(nameSchema.safeParse("x".repeat(61)).success, false);
});

test("a suggested name and a description read like a person wrote them", () => {
  assert.equal(suggestName(f), "Sales · DevRel & Community · United States");
  assert.ok(suggestName(parseFilters({})).length > 0);
  const d = describeFilters(f);
  assert.ok(d.includes("$150k+") && d.includes("OTE pay") && d.includes("Senior") && d.includes("Sorted by highest pay") && d.includes("“cloud”"));
});
