import { test } from "node:test";
import assert from "node:assert/strict";
import { isSuspendedError, SUSPENDED_MESSAGE } from "./suspended";

test("recognises the database's suspension error and nothing else", () => {
  assert.equal(isSuspendedError({ code: "42501", message: "Your account is suspended" }), true);
  assert.equal(isSuspendedError({ message: "new row violates row-level security policy" }), false);
  assert.equal(isSuspendedError({ message: "daily posting limit" }), false);
  assert.equal(isSuspendedError(null), false);
  assert.equal(isSuspendedError(undefined), false);
});
test("the message tells the user what they can still do and invents no contact", () => {
  assert.match(SUSPENDED_MESSAGE, /browse/);
  assert.doesNotMatch(SUSPENDED_MESSAGE, /@|http/);
});
