/** Fixed hostnames, timeout and size cap: ingest never fetches a user-supplied URL (docs/SECURITY.md §4). */
const ALLOWED_HOSTS = new Set(["api.ashbyhq.com", "boards-api.greenhouse.io", "api.lever.co"]);
const UA = "DevGTM-Jobs/1.0 (job board ingest)";
const TIMEOUT_MS = 15_000;
const MAX_BYTES = 25 * 1024 * 1024;

export async function fetchJson(url: string): Promise<unknown> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !ALLOWED_HOSTS.has(u.hostname)) throw new Error(`blocked host ${u.hostname}`);
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "error",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const reader = res.body?.getReader();
  if (!reader) throw new Error("empty body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("response too large");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
