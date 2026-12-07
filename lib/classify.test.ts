import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyFamily, classifyTitle, classifySeniority } from "./classify";

const keep: Array<[string, string, string]> = [
  ["Account Executive, Commercial", "sales", "mid"],
  ["Senior Enterprise Account Executive", "sales", "senior"],
  ["Sales Development Representative", "sales", "entry"],
  ["BDR, EMEA", "sales", "entry"],
  ["Account Manager, Strategic", "sales", "mid"],
  ["Solutions Engineer", "solutions", "mid"],
  ["Staff Solutions Architect", "solutions", "lead"],
  ["Sales Engineer, Enterprise", "solutions", "mid"],
  ["Forward Deployed Engineer", "solutions", "mid"],
  ["Customer Engineer", "solutions", "mid"],
  ["Developer Advocate", "devrel", "mid"],
  ["Senior Developer Relations Engineer", "devrel", "senior"],
  ["Community Manager", "devrel", "mid"],
  ["Head of Developer Relations", "devrel", "exec"],
  ["Product Marketing Manager", "marketing", "mid"],
  ["Senior Content Marketing Lead", "marketing", "senior"],
  ["Demand Generation Manager", "marketing", "mid"],
  ["Director of Growth Marketing", "marketing", "exec"],
  ["Events Manager", "marketing", "mid"],
  ["Marketing Operations Manager", "revops", "mid"],
  ["Revenue Operations Analyst", "revops", "mid"],
  ["Staff GTM Systems Engineer", "revops", "lead"],
  ["Sales Operations Manager", "revops", "mid"],
  ["Deal Desk Analyst", "revops", "mid"],
  ["Customer Success Manager", "customer_success", "mid"],
  ["Technical Account Manager", "customer_success", "mid"],
  ["Implementation Specialist", "customer_success", "mid"],
  ["Partnerships Manager", "partnerships", "mid"],
  ["Director, Channel & Alliances", "partnerships", "exec"],
  ["Sales Intern", "sales", "entry"],
  ["Associate Account Executive", "sales", "entry"],
  ["Sales Development Manager", "sales", "mid"],
];

for (const [title, family, seniority] of keep) {
  test(`keeps: ${title}`, () => {
    assert.deepEqual(classifyTitle(title), { family, seniority });
  });
}

const drop = [
  "Senior Software Engineer",
  "Backend Engineer, Platform",
  "Frontend Engineer",
  "Machine Learning Engineer",
  "Site Reliability Engineer",
  "Security Engineer",
  "Support Engineer",
  "Technical Recruiter",
  "General Counsel",
  "Senior Accountant",
  "Product Designer",
  "Brand Designer",
  "Head of People",
  "IT Systems Administrator",
  "Software Engineer, Growth",
  "Data Scientist",
  "Customer Support Specialist",
  "Finance Manager",
];

for (const title of drop) {
  test(`drops: ${title}`, () => {
    assert.equal(classifyTitle(title), null);
  });
}

test("seniority rules", () => {
  assert.equal(classifySeniority("VP of Sales"), "exec");
  assert.equal(classifySeniority("Principal Solutions Architect"), "lead");
  assert.equal(classifySeniority("Junior SDR"), "entry");
  assert.equal(classifySeniority("Customer Success Manager"), "mid");
  assert.equal(classifySeniority("Manager, Sales Development"), "mid"); // managers are Mid on the Level filter
});

// Regression cases found by auditing real rejected/kept titles from the first live ingest.
const audit: Array<[string, string | null]> = [
  ["Enterprise Account Executive - Financial Services", "sales"],
  ["Account Executive, Growth (Scale)", "sales"],
  ["Director, Solutions Architecture", "solutions"],
  ["Customer Engineering Manager", "solutions"],
  ["Americas Partner GTM Manager", "partnerships"],
  ["GTM Enablement Manager, EMEA", "revops"],
  ["Regional Director, Mid-Market, NYC", "sales"],
  ["Analyst Relations Manager | United States | Remote", "marketing"],
  ["Manager, Technical Account Management", "customer_success"],
  ["Deployed Engineer (Atlanta)", "solutions"],
  ["Principal Revenue Strategist", "revops"],
  ["Cloud Marketplace Lead", "partnerships"],
  ["Product Manager, Provider Marketplace", null],
  ["GTM, Strategic Planning", "revops"],
  ["Head of GTM Field Strategy & Ops, EMEA", "revops"],
  ["FP&A Analyst GTM", null],
  ["Talent Partner, GTM", null],
  ["Product Manager, Self-serve Growth", null],
  ["Senior Product Manager, Partnerships & Integrations", null],
  ["Principal Technical Program Manager, GTM Integration & Launch", null],
  ["Senior Revenue Accountant", null],
  ["Contract Talent Acquisition Sourcer, Sales (APJ)", null],
];
for (const [title, family] of audit) {
  test(`audit: ${title}`, () => {
    assert.equal(classifyTitle(title)?.family ?? null, family);
  });
}

test("Business Systems Analyst, Sales and Marketing is RevOps, not Marketing (LangChain, 7 Dec 2026)", () => {
  assert.equal(classifyFamily("Business Systems Analyst, Sales and Marketing"), "revops");
  assert.equal(classifyFamily("Business Systems Analyst, GTM Systems"), "revops");
  assert.equal(classifyFamily("Senior Growth Marketing Analyst"), "marketing");
  assert.equal(classifyFamily("Analyst Relations Manager | United States | Remote"), "marketing");
});

test("owner-approved classifier table (7 Dec 2026)", () => {
  for (const t of ["Executive Assistant, Marketing", "Executive Assistant, Product and Marketing", "Art Director - Brand"]) assert.equal(classifyFamily(t), null, t);
  const revops = ["Sales Commissions Analyst", "Senior Systems Engineer - Go-To-Market Data Team", "Operations Manager, Field Engineering", "Operations Manager, Strategic Partnerships", "Senior Customer Success Operations Manager", "Marketing Strategy and Operations Lead", "Senior Growth Operations Manager"];
  for (const t of revops) assert.equal(classifyFamily(t), "revops", t);
});
