import { revalidatePath, updateTag } from "next/cache";

/**
 * Call from Server Actions after any job is published or changes status (post, edit, close, later admin approve).
 * `updateTag` expires the cached feed and job reads immediately (revalidateTag(..., "max") serves stale data first).
 * Paths are revalidated too so the feed and every job page re-render on the next request.
 */
export function refreshJobs() {
  updateTag("jobs");
  revalidatePath("/");
  revalidatePath("/jobs/[slug]", "page");
  revalidatePath("/dashboard");
}
