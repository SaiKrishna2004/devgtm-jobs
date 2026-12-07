import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// WCAG AA: body text needs 4.5:1. Reads the real CSS variables, so a token change that breaks contrast fails the build.
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const block = (sel: string) => css.split(sel + " {")[1].split("}")[0];
const token = (b: string, name: string) => {
  const m = b.match(new RegExp(`--${name}:\\s*([\\d.]+) ([\\d.]+)% ([\\d.]+)%`))!;
  return [+m[1], +m[2], +m[3]] as [number, number, number];
};
function rgb([h, s, l]: [number, number, number]) {
  const S = s / 100, L = l / 100, k = (n: number) => (n + h / 30) % 12, a = S * Math.min(L, 1 - L);
  return [0, 8, 4].map((n) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))));
}
const lum = (c: [number, number, number]) => {
  const [r, g, b] = rgb(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: [number, number, number], b: [number, number, number]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

for (const [theme, sel] of [["light", ":root"], ["dark", ".dark"]] as const) {
  const b = block(sel);
  for (const [fg, bg] of [["muted-foreground", "background"], ["muted-foreground", "muted"], ["muted-foreground", "brand-soft"], ["foreground", "background"], ["brand", "brand-soft"], ["brand", "background"]]) {
    test(`${theme}: ${fg} on ${bg} is at least 4.5:1`, () => {
      const r = ratio(token(b, fg), token(b, bg));
      assert.ok(r >= 4.5, `${fg} on ${bg} in ${theme} is ${r.toFixed(2)}:1`);
    });
  }
}
