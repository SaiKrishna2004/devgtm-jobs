import test from "node:test";
import assert from "node:assert/strict";
import { boardHealth, sortByHealth, type BoardRow } from "./board-health";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const ok: BoardRow = { consecutive_failures: 0, last_ok_at: "2026-12-07T03:00:00Z", last_checked_at: "2026-12-07T03:00:00Z", last_error: null, last_duration_ms: 400, listing_count: 20, kept_count: 5 };

test("a board that failed 3 runs in a row is flagged with the error", () => {
  const h = boardHealth({ ...ok, consecutive_failures: 3, last_error: "HTTP 404" }, NOW);
  assert.equal(h.status, "failing");
  assert.match(h.why, /3 failed runs in a row: HTTP 404/);
  assert.equal(boardHealth({ ...ok, consecutive_failures: 2 }, NOW).status, "ok"); // two is a bad day, not a flag
});
test("no success for 3 days is stale; an empty board and a slow board are called out; healthy is ok", () => {
  assert.equal(boardHealth({ ...ok, last_ok_at: "2026-12-03T03:00:00Z" }, NOW).status, "stale");
  assert.equal(boardHealth({ ...ok, last_ok_at: null }, NOW).status, "stale");
  assert.equal(boardHealth({ ...ok, listing_count: 0, kept_count: 0 }, NOW).status, "empty");
  assert.equal(boardHealth({ ...ok, last_duration_ms: 7200 }, NOW).status, "slow");
  assert.equal(boardHealth(ok, NOW).status, "ok");
  assert.equal(boardHealth({ ...ok, last_checked_at: null }, NOW).status, "unknown");
});
test("worst boards sort first, then by name", () => {
  const rows = [
    { name: "B", health: { status: "ok" as const } }, { name: "A", health: { status: "ok" as const } },
    { name: "Z", health: { status: "failing" as const } }, { name: "M", health: { status: "slow" as const } },
  ];
  assert.deepEqual(sortByHealth(rows).map((r) => r.name), ["Z", "M", "A", "B"]);
});
