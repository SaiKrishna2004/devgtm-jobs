import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Migration 0009's functions and columns are not in lib/database.types.ts yet (regenerate it after `supabase db push`).
 * Until then the admin console talks to them through this loose view of the client.
 */
export type Loose = {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
};
export const loose = (c: SupabaseClient): Loose => c as unknown as Loose;
