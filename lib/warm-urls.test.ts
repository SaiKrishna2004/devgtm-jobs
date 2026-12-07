import test from "node:test";
import assert from "node:assert/strict";
import { warmPaths } from "./warm-urls";

test("warm list: home first, every family, biggest countries by count, no duplicates, capped", () => {
  const p = warmPaths({ "United States": 500, India: 30, Anywhere: 99, Germany: 40, "United Kingdom": 120, France: 5, Canada: 60, Ireland: 20, Spain: 1 });
  assert.equal(p[0], "/");
  assert.equal(new Set(p).size, p.length);
  for (const f of ["sales", "solutions", "devrel", "marketing", "revops", "customer_success", "partnerships"]) assert.ok(p.includes(`/?family=${f}`));
  const countries = p.filter((x) => x.startsWith("/?country=")).map((x) => decodeURIComponent(x.slice(10)));
  assert.deepEqual(countries, ["United States", "United Kingdom", "Canada", "Germany", "India", "Ireland"]);
  assert.ok(!p.some((x) => x.includes("Anywhere")));
  assert.equal(warmPaths({}, 5).length, 5);
  assert.deepEqual(warmPaths({}, 0).length, 1);
});
