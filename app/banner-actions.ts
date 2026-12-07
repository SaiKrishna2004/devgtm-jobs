"use server";

import { z } from "zod";
import { allow } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const placement = z.enum(["header", "inline", "tracker", "about"]);

/** Reo link click, counted by placement for the admin Overview. Rate limited (per salted IP hash); nothing about the visitor is stored. */
export async function logBannerClick(campaign: string): Promise<void> {
  const p = placement.safeParse(campaign);
  if (!p.success) return;
  if (!(await allow("banner", 60))) return;
  await createAdminClient().from("banner_clicks").insert({ placement: p.data });
}
