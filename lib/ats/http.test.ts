import assert from "node:assert/strict";
import { test } from "node:test";
import { ALLOWED_HOSTS, HttpError, createLimiter, fetchJson, isRetryable, withRetry } from "./http";

const noSleep = async () => {};
const timeout = () => Object.assign(new Error("timed out"), { name: "TimeoutError" });

test("only timeouts and 5xx are retried", () => {
  for (const s of [500, 502, 503, 504, 599]) assert.equal(isRetryable(new HttpError(s)), true, String(s));
  for (const s of [400, 401, 403, 404, 410, 429]) assert.equal(isRetryable(new HttpError(s)), false, String(s));
  assert.equal(isRetryable(timeout()), true);
  assert.equal(isRetryable(Object.assign(new Error("x"), { name: "AbortError" })), true);
  assert.equal(isRetryable(new SyntaxError("bad json")), false);
  assert.equal(isRetryable(new Error("response too large")), false);
  assert.equal(isRetryable(new Error("blocked host evil.com")), false);
});

test("withRetry retries a 503 then succeeds, backing off", async () => {
  let calls = 0;
  const waits: number[] = [];
  const out = await withRetry(async () => { if (++calls < 3) throw new HttpError(503); return "ok"; }, { sleep: async (ms) => { waits.push(ms); }, random: () => 0 });
  assert.equal(out, "ok");
  assert.equal(calls, 3);
  assert.deepEqual(waits, [500, 1500]);
});

test("withRetry gives up after 3 attempts and throws the last error", async () => {
  let calls = 0;
  await assert.rejects(withRetry(async () => { calls++; throw timeout(); }, { sleep: noSleep }), /timed out/);
  assert.equal(calls, 3);
});

test("withRetry never retries a 404 or a parse error", async () => {
  let calls = 0;
  await assert.rejects(withRetry(async () => { calls++; throw new HttpError(404); }, { sleep: noSleep }), /HTTP 404/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(withRetry(async () => { calls++; throw new SyntaxError("x"); }, { sleep: noSleep }));
  assert.equal(calls, 1);
});

test("the limiter never runs more than 6 at once or more than 2 per host, and finishes everything", async () => {
  const lim = createLimiter(6, 2, 0, noSleep);
  let active = 0, maxTotal = 0, done = 0;
  const per = new Map<string, number>(), maxPer = new Map<string, number>();
  const hosts = ["a.test", "b.test", "c.test", "d.test"];
  const tasks = Array.from({ length: 60 }, (_, i) => {
    const h = hosts[i % (i < 40 ? 1 : hosts.length)]; // 40 jobs hammer one host first
    return lim.run(h, async () => {
      active++; per.set(h, (per.get(h) ?? 0) + 1);
      maxTotal = Math.max(maxTotal, active); maxPer.set(h, Math.max(maxPer.get(h) ?? 0, per.get(h)!));
      await new Promise((r) => setTimeout(r, 2));
      active--; per.set(h, per.get(h)! - 1); done++;
    });
  });
  await Promise.all(tasks);
  assert.equal(done, 60);
  assert.ok(maxTotal <= 6, `total in flight reached ${maxTotal}`);
  for (const [h, m] of maxPer) assert.ok(m <= 2, `${h} reached ${m}`);
  assert.equal(maxPer.get("a.test"), 2);
});

test("the limiter releases its slot when a task throws", async () => {
  const lim = createLimiter(1, 1, 0, noSleep);
  await assert.rejects(lim.run("x", async () => { throw new Error("boom"); }), /boom/);
  assert.equal(await lim.run("x", async () => "next"), "next");
});

test("hosts that are not on the allow-list stay blocked (no request is made)", async () => {
  for (const url of ["https://evil.example/api", "http://api.ashbyhq.com/x", "https://api.ashbyhq.com.evil.example/x", "https://boards-api.greenhouse.io.evil.example/", "https://localhost/", "https://169.254.169.254/latest/meta-data"]) {
    await assert.rejects(fetchJson(url), /blocked host/, url);
  }
  assert.ok(ALLOWED_HOSTS.has("api.ashbyhq.com") && ALLOWED_HOSTS.has("boards-api.greenhouse.io") && ALLOWED_HOSTS.has("api.lever.co"));
});
