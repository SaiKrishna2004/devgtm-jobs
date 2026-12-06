import { test } from "node:test";
import assert from "node:assert/strict";
import { plainTextToHtml } from "./plaintext";

test("paragraphs and bullets", () => {
  assert.equal(plainTextToHtml("Hello\nworld\n\n- a\n- b"), "<p>Hello<br />world</p><ul><li>a</li><li>b</li></ul>");
});

test("markup is escaped, not rendered", () => {
  const h = plainTextToHtml('<script>alert(1)</script> <a href="javascript:x">x</a>');
  assert.ok(!h.includes("<script"));
  assert.ok(!h.includes("<a"));
});
