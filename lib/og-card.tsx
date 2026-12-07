import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { REO_PATHS } from "@/lib/og-mark";

export const OG_SIZE = { width: 1200, height: 630 };

type Card = { eyebrow: string; title: string; lines?: string[]; badge?: string | null };

/** One 1200x630 link-preview card: text left-aligned on a calm dark panel, the Reo mark and product name at the bottom. */
const font = (file: string) => readFile(join(process.cwd(), "lib", "og-fonts", file));
let fonts: Promise<[Buffer, Buffer]> | null = null;

export async function ogCard({ eyebrow, title, lines = [], badge }: Card): Promise<ImageResponse> {
  // Geist, the site's own typeface, loaded into satori. Without it the default font's word spacing leaves double gaps.
  fonts ??= Promise.all([font("Geist-Regular.ttf"), font("Geist-Bold.ttf")]);
  const [regular, bold] = await fonts;
  const long = title.length > 70;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", background: "linear-gradient(135deg,#12101f 0%,#1b1740 100%)", color: "#fff", fontFamily: "Geist" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 32, color: "#a99cff" }}>{eyebrow}</div>
          <div style={{ display: "flex", marginTop: 24, fontSize: long ? 60 : 76, fontWeight: 700, lineHeight: 1.1, maxWidth: 1040 }}>{title.length > 110 ? `${title.slice(0, 107)}…` : title}</div>
          {lines.map((l) => (
            <div key={l} style={{ display: "flex", marginTop: 20, fontSize: 36, color: "#d4d0f5" }}>{l}</div>
          ))}
          {badge && (
            <div style={{ display: "flex", marginTop: 32 }}>
              <div style={{ display: "flex", padding: "10px 22px", borderRadius: 12, background: "#2d2866", fontSize: 36, color: "#fff" }}>{badge}</div>
            </div>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 600, color: "#fff", borderTop: "1px solid #2d2866", paddingTop: 28 }}>
          <svg width="48" height="53" viewBox="0 0 119 132" xmlns="http://www.w3.org/2000/svg">
            {REO_PATHS.map(([d, fill], i) => <path key={i} d={d} fill={fill} />)}
          </svg>
          <span style={{ display: "flex" }}>DevGTM Jobs,&nbsp;<span style={{ color: "#a99cff" }}>by Reo.Dev</span></span>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: [{ name: "Geist", data: regular, weight: 400, style: "normal" }, { name: "Geist", data: bold, weight: 700, style: "normal" }] },
  );
}
