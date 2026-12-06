import { test } from "node:test";
import assert from "node:assert/strict";
import { extractRegion, extractWorkplace, extractFounding, extractYearsMin, extractVisa, extractSalary } from "./facts";

test("region from location", () => {
  assert.equal(extractRegion("Remote - Germany", ""), "emea");
  assert.equal(extractRegion("San Francisco, CA", ""), "north_america");
  assert.equal(extractRegion("Remote, AMER", ""), "north_america");
  assert.equal(extractRegion("Bengaluru, India", ""), "apac");
  assert.equal(extractRegion("São Paulo, Brazil", ""), "latam");
  assert.equal(extractRegion("Anywhere", ""), "global");
  assert.equal(extractRegion("London or New York", ""), null); // ambiguous is never guessed
  assert.equal(extractRegion("Remote", "This role is open across EMEA."), "emea");
  assert.equal(extractRegion(null, ""), null);
});

test("workplace", () => {
  assert.equal(extractWorkplace("NYC", "Hybrid", ""), "hybrid");
  assert.equal(extractWorkplace("Remote - Germany", null, ""), "remote");
  assert.equal(extractWorkplace("Austin", "OnSite", ""), "onsite");
  assert.equal(extractWorkplace("Austin", null, "plain"), "unknown");
});

test("founding", () => {
  assert.equal(extractFounding("Founding Account Executive", ""), true);
  assert.equal(extractFounding("Account Executive", "You will be our first GTM hire."), true);
  assert.equal(extractFounding("Account Executive", "You will be employee #12."), true);
  assert.equal(extractFounding("Account Executive", "Our founding team built the product."), false);
});

test("years_min", () => {
  assert.equal(extractYearsMin("Requirements: 5+ years of sales experience"), 5);
  assert.equal(extractYearsMin("Qualifications\n3-5 years in a developer-facing role"), 3);
  assert.equal(extractYearsMin("We were founded 10 years ago. Requirements: 2 years experience"), 2);
  assert.equal(extractYearsMin("Great team, no experience stated"), null);
});

test("visa", () => {
  assert.equal(extractVisa("Visa sponsorship is available for this role."), true);
  assert.equal(extractVisa("We are unable to offer visa sponsorship."), false);
  assert.equal(extractVisa("We do not provide visa sponsorship at this time"), false);
  assert.equal(extractVisa("This position is generally not eligible for new visa sponsorship."), false);
  assert.equal(extractVisa("We will not sponsor work visas for this role"), false);
  assert.equal(extractVisa("Executive Sponsorship - align with partner leadership"), null);
  assert.equal(extractVisa("Technology controlled under export laws without sponsorship for an export license."), null);
  assert.equal(extractVisa("Join our team."), null);
});

test("salary text fallback", () => {
  assert.deepEqual(extractSalary("Base pay: $150,000 - $200,000 per year"), { min: 150000, max: 200000, currency: "USD", period: "year" });
  assert.deepEqual(extractSalary("Range $140K–$180K OTE"), { min: 140000, max: 180000, currency: "USD", period: "year" });
  assert.deepEqual(extractSalary("£70,000 to £90,000"), { min: 70000, max: 90000, currency: "GBP", period: "year" });
  assert.deepEqual(extractSalary("$40 - $55 per hour"), { min: 40, max: 55, currency: "USD", period: "hour" });
  assert.deepEqual(extractSalary("OTE range is between $282,440 and 353,050 USD/year"), { min: 282440, max: 353050, currency: "USD", period: "year" });
  assert.equal(extractSalary("We raised $10-20 million"), null);
  assert.equal(extractSalary("Competitive pay"), null);
});
