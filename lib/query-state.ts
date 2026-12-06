/** What a page should show for a Supabase result. A failed query is NEVER an empty list. */
export type QueryState<T> = { kind: "error" } | { kind: "empty" } | { kind: "rows"; rows: T[] };

export function queryState<T>(r: { data: T[] | null; error: unknown }): QueryState<T> {
  if (r.error || !r.data) return { kind: "error" };
  return r.data.length === 0 ? { kind: "empty" } : { kind: "rows", rows: r.data };
}
