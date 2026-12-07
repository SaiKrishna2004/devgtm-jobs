import { test } from "node:test";
import assert from "node:assert/strict";
import { broadeners } from "./broaden";
import { parseFilters } from "./jobs";

test("one broadener per filter that is on, with the right patch", () => {
  const f = parseFilters({ minpay: "150", posted: "24h", country: "Germany", family: "sales" });
  const b = broadeners(f);
  assert.deepEqual(b.map((x) => x.label), ["Remove $150k+", "Any date", "All countries", "Remove Sales"]);
  assert.equal(b[1].patch.posted, "");
  assert.deepEqual(broadeners(parseFilters({})), []);
});
