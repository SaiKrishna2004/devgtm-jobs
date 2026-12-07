/** USD value of one unit of each currency. Fetched during ingest into fx_rates; the table below is only a fallback if it is empty. */
export type Rates = Record<string, number>;

export const FALLBACK_USD_PER: Rates = { USD: 1, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.65, SGD: 0.74, CHF: 1.12, INR: 0.012, JPY: 0.0067, SEK: 0.095, NOK: 0.093, DKK: 0.145, PLN: 0.25, BRL: 0.18, ILS: 0.27 };

export function ratesFromRows(rows: { currency: string; usd_per: number | string }[] | null | undefined): Rates {
  const r: Rates = { ...FALLBACK_USD_PER };
  for (const x of rows ?? []) {
    const v = Number(x.usd_per);
    if (/^[A-Z]{3}$/.test(x.currency) && Number.isFinite(v) && v > 0) r[x.currency] = v;
  }
  return r;
}

/** frankfurter.app serves the European Central Bank's daily reference rates, no key. Rates come as units per 1 USD. */
export function parseFrankfurter(body: unknown): { date: string; rows: { currency: string; usd_per: number }[] } | null {
  const b = body as { date?: unknown; rates?: Record<string, unknown> } | null;
  if (!b || typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || !b.rates || typeof b.rates !== "object") return null;
  const rows = Object.entries(b.rates)
    .filter(([c, v]) => /^[A-Z]{3}$/.test(c) && typeof v === "number" && v > 0)
    .map(([currency, v]) => ({ currency, usd_per: 1 / (v as number) }))
    // A rate more than 40% away from the built-in reference is a bad upstream value, not a market move: skip it (the old row stays).
    .filter((r) => !FALLBACK_USD_PER[r.currency] || Math.abs(r.usd_per / FALLBACK_USD_PER[r.currency] - 1) < 0.4);
  if (rows.length < 5) return null;
  return { date: b.date, rows: [{ currency: "USD", usd_per: 1 }, ...rows] };
}

export async function fetchFrankfurter(): Promise<ReturnType<typeof parseFrankfurter>> {
  for (const url of ["https://api.frankfurter.app/latest?from=USD", "https://api.frankfurter.dev/v1/latest?base=USD"]) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const parsed = parseFrankfurter(await res.json());
      if (parsed) return parsed;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

const PER_YEAR: Record<string, number> = { year: 1, month: 12, hour: 2080 };
/** Yearly pay in USD (top of the range), or null when there is none or the currency has no rate. */
export function toAnnualUsd(p: { max: number | null; min: number | null; currency: string | null; period: string | null }, rates: Rates): number | null {
  if (!p.currency || (p.min == null && p.max == null)) return null;
  const rate = rates[p.currency.toUpperCase()];
  if (!rate) return null;
  return Math.max(p.min ?? 0, p.max ?? 0) * (PER_YEAR[p.period ?? "year"] ?? 1) * rate;
}
