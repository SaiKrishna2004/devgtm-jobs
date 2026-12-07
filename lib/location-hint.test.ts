import { test } from "node:test";
import assert from "node:assert/strict";
import { refineLocation } from "./location-hint";
import { parseCountries } from "./countries";

test("a generic location takes the country the title names", () => {
  assert.equal(refineLocation("Remote", "Senior Sales Engineer - UK"), "Remote; United Kingdom");
  assert.equal(refineLocation("Remote", "Enterprise Account Executive III - UAE"), "Remote; United Arab Emirates");
  assert.deepEqual(parseCountries(refineLocation("Remote", "Marketing Automation Manager - Canada, Spain, India")!), ["Canada", "Spain", "India"]);
  assert.deepEqual(parseCountries(refineLocation("Remote", "Enterprise Account Executive - California")!), ["United States"]);
});
test("regions become countries or stay as text; no region and no place keeps the original", () => {
  assert.deepEqual(parseCountries(refineLocation("Remote", "Technical Account Manager- DACH")!), ["Germany", "Austria", "Switzerland"]);
  assert.equal(refineLocation("Remote", "Senior Field Marketing Activation Manager - EMEA"), "Remote; EMEA");
  assert.equal(refineLocation("Remote", "Growth Marketer"), "Remote");
  assert.equal(refineLocation(null, "Growth Marketer"), null);
});
test("a real location is never overwritten by the title", () => {
  assert.equal(refineLocation("Berlin, Germany", "Account Executive - UK"), "Berlin, Germany");
  assert.equal(refineLocation("New York", "Sales Lead - EMEA"), "New York");
});
