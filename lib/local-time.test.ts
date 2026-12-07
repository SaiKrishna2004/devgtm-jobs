import { test } from "node:test";
import assert from "node:assert/strict";
import { relativeDayTime } from "../components/local-time";

const now = new Date("2026-12-08T10:00:00Z");
test("relative day and time, in the viewer's zone", () => {
  assert.equal(relativeDayTime(new Date("2026-12-08T01:28:00Z"), now, "en-US", "UTC"), "today, 1:28 AM");
  assert.equal(relativeDayTime(new Date("2026-12-07T23:05:00Z"), now, "en-US", "UTC"), "yesterday, 11:05 PM");
  assert.equal(relativeDayTime(new Date("2026-12-05T09:00:00Z"), now, "en-US", "UTC"), "5 Dec, 9:00 AM");
  // the same instant is "yesterday" in Los Angeles but "today" in UTC
  assert.equal(relativeDayTime(new Date("2026-12-08T01:28:00Z"), new Date("2026-12-08T10:00:00Z"), "en-US", "America/Los_Angeles"), "yesterday, 5:28 PM");
});
