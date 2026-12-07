/** Fixed hostnames, timeout and size cap: ingest never fetches a user-supplied URL (docs/SECURITY.md §4). */
export const ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  "api.ashbyhq.com", "boards-api.greenhouse.io", "api.lever.co",
  "api.smartrecruiters.com",   // SmartRecruiters Posting API (documented, public)
  "www.workable.com",          // Workable's documented public account endpoint; it redirects once to the host below
  "apply.workable.com",
]);
/** Recruitee serves each company from its own subdomain, so that one ATS is allowed by pattern: one label of letters, digits and hyphens, then .recruitee.com. */
const RECRUITEE_HOST = /^[a-z0-9](?:[a-z0-9-]{0,62})\.recruitee\.com$/;
export const isAllowedHost = (host: string) => ALLOWED_HOSTS.has(host) || RECRUITEE_HOST.test(host);
const UA = "DevGTM-Jobs/1.0 (job board ingest)";
const TIMEOUT_MS = 15_000;
const MAX_BYTES = 25 * 1024 * 1024;

export class HttpError extends Error {
  constructor(readonly status: number) { super(`HTTP ${status}`); this.name = "HttpError"; }
}

/** Retry only what is likely temporary: a timeout, or a 5xx. Never a 4xx (the board is gone or we are not allowed), never a parse error. */
export function isRetryable(e: unknown): boolean {
  if (e instanceof HttpError) return e.status >= 500 && e.status <= 599;
  const name = (e as { name?: string } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Up to `attempts` tries, waiting 500 ms then 1.5 s (plus jitter) between them. */
export async function withRetry<T>(fn: () => Promise<T>, o: { attempts?: number; baseMs?: number; sleep?: (ms: number) => Promise<unknown>; random?: () => number } = {}): Promise<T> {
  const attempts = o.attempts ?? 3, baseMs = o.baseMs ?? 500, wait = o.sleep ?? sleep, rand = o.random ?? Math.random;
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= attempts || !isRetryable(e)) throw e;
      await wait(baseMs * 3 ** (i - 1) + Math.floor(rand() * 200));
    }
  }
}

/** At most `total` requests in flight, at most `perHost` to one host, and `minGapMs` between two starts to the same host. */
export function createLimiter(total: number, perHost: number, minGapMs = 0, wait: (ms: number) => Promise<unknown> = sleep) {
  let active = 0;
  const perActive = new Map<string, number>();
  const lastStart = new Map<string, number>();
  const queue: { host: string; go: () => void }[] = [];
  const pump = () => {
    for (let i = 0; i < queue.length && active < total; ) {
      const q = queue[i];
      if ((perActive.get(q.host) ?? 0) >= perHost) { i++; continue; }
      queue.splice(i, 1);
      active++;
      perActive.set(q.host, (perActive.get(q.host) ?? 0) + 1);
      q.go();
    }
  };
  return {
    async run<T>(host: string, fn: () => Promise<T>): Promise<T> {
      await new Promise<void>((go) => { queue.push({ host, go }); pump(); });
      try {
        const gap = minGapMs - (Date.now() - (lastStart.get(host) ?? 0));
        if (gap > 0) await wait(gap);
        lastStart.set(host, Date.now());
        return await fn();
      } finally {
        active--;
        perActive.set(host, (perActive.get(host) ?? 1) - 1);
        pump();
      }
    },
  };
}

/** The ingest's shared limiter: 6 requests at once, at most 2 per ATS host, 100 ms between starts to a host. */
export const ATS_LIMITER = createLimiter(6, 2, 100);

async function fetchOnce(url: string, redirects = 1): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "manual",
  });
  // One redirect at most, and only to another allowed ATS host over https (Workable's documented endpoint hands over to apply.workable.com).
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get("location");
    if (redirects < 1 || !loc) throw new Error("unexpected redirect");
    const next = new URL(loc, url);
    if (next.protocol !== "https:" || !isAllowedHost(next.hostname)) throw new Error(`blocked host ${next.hostname}`);
    await res.body?.cancel();
    return fetchOnce(next.toString(), redirects - 1);
  }
  if (!res.ok) throw new HttpError(res.status);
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

export async function fetchJson(url: string): Promise<unknown> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !isAllowedHost(u.hostname)) throw new Error(`blocked host ${u.hostname}`);
  return withRetry(() => ATS_LIMITER.run(u.hostname, () => fetchOnce(url)));
}
