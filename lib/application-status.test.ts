import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPLOYER_STATUSES, STAGES, STAGE_LABELS, STATUS_HINTS, STATUS_LABELS, STATUS_TONE, isAppStatus, isEmployerStatus, isStage } from "./application-status";

test("withdrawn is never an employer status", () => {
  assert.equal(isEmployerStatus("withdrawn"), false);
  assert.equal(isAppStatus("withdrawn"), true);
});
test("unknown values are rejected", () => {
  for (const v of ["hired", "", null, undefined, "Offer", 3]) assert.equal(isAppStatus(v), false);
  assert.equal(isStage("applied"), true);
  assert.equal(isStage("hired"), false);
});
test("every status has a label, hint and tone; every stage a label", () => {
  for (const s of [...EMPLOYER_STATUSES, "withdrawn"] as const) {
    assert.ok(STATUS_LABELS[s] && STATUS_HINTS[s] && STATUS_TONE[s], s);
  }
  for (const s of STAGES) assert.ok(STAGE_LABELS[s]);
});
test("the 'not selected' copy is kind: no blame, no 'rejected', no 'unfortunately'", () => {
  const t = STATUS_HINTS.not_selected.toLowerCase();
  assert.ok(!/reject|unfortunately|failed|you were not/.test(t));
  assert.ok(t.includes("keep going"));
  assert.equal(STAGE_LABELS.rejected, "Not selected");
});
