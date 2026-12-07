import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, locationSummary, splitLocations } from "./format";

test("splits semicolon-separated ATS locations and dedupes", () => {
  const l = splitLocations("Illinois, USA, Remote; Iowa, USA, Remote; illinois, usa, remote ; Texas, USA");
  assert.deepEqual(l, ["Illinois, USA", "Iowa, USA", "Texas, USA"]);
  assert.equal(locationSummary(l), "Illinois, USA +2 more");
});

test("bare workplace words are not locations", () => {
  assert.deepEqual(splitLocations("Hybrid"), []);
  assert.deepEqual(splitLocations("Remote"), []);
  assert.deepEqual(splitLocations("Remote; London, UK"), ["London, UK"]);
  assert.deepEqual(splitLocations(null), []);
});

test("ago floors, so 47h is 1d (never '2d' while still inside the 48h New window)", () => {
  assert.equal(ago(new Date(Date.now() - 47 * 3600e3).toISOString()), "1d ago");
  assert.equal(ago(new Date(Date.now() - 50 * 3600e3).toISOString()), "2d ago");
});

test("an empty location is never shown empty", () => {
  assert.equal(locationSummary([]), "Location not listed");
  assert.equal(locationSummary(splitLocations(null)), "Location not listed");
  assert.equal(locationSummary(splitLocations("Distributed")), "Distributed");
});

test("compactCount for GitHub stars", async () => {
  const { compactCount } = await import("./format");
  assert.equal(compactCount(48123), "48k");
  assert.equal(compactCount(4812), "4.8k");
  assert.equal(compactCount(4000), "4k");
  assert.equal(compactCount(812), "812");
});
