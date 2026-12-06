import { sanitizeJobHtml } from "@/lib/sanitize";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Employer plain text -> HTML: blank-line separated paragraphs, lines starting with "- " become bullets,
 * lines starting with "## " become headings. Everything is escaped first, then run through the same
 * sanitizer as ATS jobs, so every job page renders one sanitized column.
 */
export function plainTextToHtml(text: string): string {
  const blocks = text.replace(/\r\n?/g, "\n").trim().split(/\n{2,}/);
  const out: string[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd()).filter(Boolean);
    let list: string[] = [];
    let para: string[] = [];
    const flushList = () => { if (list.length) out.push(`<ul>${list.map((l) => `<li>${l}</li>`).join("")}</ul>`); list = []; };
    const flushPara = () => { if (para.length) out.push(`<p>${para.join("<br>")}</p>`); para = []; };
    for (const line of lines) {
      if (/^- /.test(line)) { flushPara(); list.push(esc(line.slice(2).trim())); }
      else if (/^## /.test(line)) { flushList(); flushPara(); out.push(`<h3>${esc(line.slice(3).trim())}</h3>`); }
      else { flushList(); para.push(esc(line.trim())); }
    }
    flushList();
    flushPara();
  }
  return sanitizeJobHtml(out.join(""));
}
