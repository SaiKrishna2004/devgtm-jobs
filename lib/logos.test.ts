import assert from "node:assert/strict";
import { test } from "node:test";
import { isAllowedLogoUrl, logoCandidates, sniffImage } from "./logos";

const pad = (head: number[]) => Uint8Array.from([...head, ...new Array(200).fill(7)]);

test("candidates are the company's own domain first, then one fixed fallback", () => {
  const c = logoCandidates("Supabase.com");
  assert.equal(c[0], "https://supabase.com/apple-touch-icon.png");
  assert.ok(c.every((u) => u.startsWith("https://")));
  assert.ok(c.some((u) => u.startsWith("https://www.google.com/s2/favicons?domain=supabase.com")));
});

test("only the company's domain, its subdomains and the fallback service are allowed, after redirects too", () => {
  assert.equal(isAllowedLogoUrl("https://supabase.com/favicon.ico", "supabase.com"), true);
  assert.equal(isAllowedLogoUrl("https://www.supabase.com/x.png", "supabase.com"), true);
  assert.equal(isAllowedLogoUrl("https://cdn.supabase.com/x.png", "supabase.com"), true);
  assert.equal(isAllowedLogoUrl("https://t0.gstatic.com/faviconV2?x", "supabase.com"), true);
  assert.equal(isAllowedLogoUrl("https://evil.com/x.png", "supabase.com"), false);
  assert.equal(isAllowedLogoUrl("https://supabase.com.evil.com/x.png", "supabase.com"), false);
  assert.equal(isAllowedLogoUrl("https://notsupabase.com/x.png", "supabase.com"), false);
  assert.equal(isAllowedLogoUrl("http://supabase.com/x.png", "supabase.com"), false);
  assert.equal(isAllowedLogoUrl("http://169.254.169.254/latest", "supabase.com"), false);
  assert.equal(isAllowedLogoUrl("not a url", "supabase.com"), false);
});

test("images are recognised by their bytes; SVG, HTML and oversize are refused", () => {
  assert.equal(sniffImage(pad([0x89, 0x50, 0x4e, 0x47]))?.ext, "png");
  assert.equal(sniffImage(pad([0xff, 0xd8, 0xff]))?.ext, "jpg");
  assert.equal(sniffImage(pad([0x00, 0x00, 0x01, 0x00]))?.mime, "image/x-icon");
  assert.equal(sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'>" + " ".repeat(200) + "</svg>")), null);
  assert.equal(sniffImage(new TextEncoder().encode("<!doctype html><html>" + " ".repeat(200))), null);
  assert.equal(sniffImage(pad([0x89, 0x50, 0x4e, 0x47]).slice(0, 50)), null); // too small to be a real logo
  assert.equal(sniffImage(new Uint8Array(300_000).fill(0x89)), null); // too big
});
