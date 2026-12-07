import assert from "node:assert/strict";
import { test } from "node:test";
import { runState, shouldDispatch, unfinishedToFail } from "./ingest-watchdog";

const NOW = Date.parse("2026-12-08T04:00:00Z");
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

test("dispatch when the newest run is older than 20 h, or there are none", () => {
  assert.equal(shouldDispatch([], NOW), true);
  assert.equal(shouldDispatch([{ id: 1, started_at: ago(21), finished_at: ago(21) }], NOW), true);
  assert.equal(shouldDispatch([{ id: 1, started_at: ago(19), finished_at: ago(19) }], NOW), false);
});
test("an unfinished run under 20 min is working: no dispatch; an old unfinished one counts by its start time", () => {
  assert.equal(shouldDispatch([{ id: 2, started_at: ago(0.1), finished_at: null }], NOW), false);
  assert.equal(shouldDispatch([{ id: 2, started_at: ago(25), finished_at: null }], NOW), true);
});
test("unfinished runs older than 20 min are failed; finished and fresh ones are not", () => {
  const runs = [{ id: 1, started_at: ago(1), finished_at: null }, { id: 2, started_at: ago(0.1), finished_at: null }, { id: 3, started_at: ago(3), finished_at: ago(3) }];
  assert.deepEqual(unfinishedToFail(runs, NOW), [1]);
  assert.equal(runState(runs[0], NOW), "failed");
  assert.equal(runState(runs[1], NOW), "running");
  assert.equal(runState(runs[2], NOW), "finished");
});
