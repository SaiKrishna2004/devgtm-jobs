import assert from "node:assert/strict";
import { test } from "node:test";
import { queryState } from "./query-state";

test("an error is an error, even with no data (the old code showed 'No roles yet')", () => {
  assert.equal(queryState({ data: null, error: { message: 'column "rejection_reason" does not exist' } }).kind, "error");
});
test("an error wins over leftover data", () => {
  assert.equal(queryState({ data: [1], error: { message: "x" } }).kind, "error");
});
test("missing data without an error is still an error, not empty", () => {
  assert.equal(queryState({ data: null, error: null }).kind, "error");
});
test("an empty list is empty", () => {
  assert.equal(queryState({ data: [], error: null }).kind, "empty");
});
test("rows are rows", () => {
  const s = queryState({ data: [1, 2], error: null });
  assert.equal(s.kind, "rows");
  if (s.kind === "rows") assert.deepEqual(s.rows, [1, 2]);
});
