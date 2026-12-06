import { z } from "zod";

export const FAMILIES = ["sales", "solutions", "devrel", "marketing", "revops", "customer_success", "partnerships"] as const;
export const WORKPLACES = ["remote", "hybrid", "onsite"] as const;

const optInt = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? Number(v.replace(/[, ]/g, "")) : v),
  z.number().int().min(1).max(10_000_000).optional(),
);

export const jobSchema = z
  .object({
    title: z.string().trim().min(3, "Title is too short").max(140),
    role_family: z.enum(FAMILIES, { message: "Pick a role family" }),
    location: z.string().trim().min(2, "Add a location").max(200),
    workplace: z.enum(WORKPLACES, { message: "Pick a workplace" }),
    salary_min: optInt,
    salary_max: optInt,
    salary_currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency like USD").optional().or(z.literal("").transform(() => undefined)),
    description: z.string().trim().min(50, "Describe the role in at least 50 characters").max(12000),
  })
  .refine((j) => (j.salary_min == null && j.salary_max == null) || !!j.salary_currency, { path: ["salary_currency"], message: "Add a currency for the salary" })
  .refine((j) => j.salary_min == null || j.salary_max == null || j.salary_min <= j.salary_max, { path: ["salary_max"], message: "Max must be at least min" });

export const companySchema = z.object({
  name: z.string().trim().min(1, "Company name is required").max(100),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .transform((d) => d.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, ""))
    .pipe(z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, "Enter a domain like acme.dev").max(100))
    .refine((d) => !FREE_MAIL.has(d), "Use your company's own domain, not a personal email provider"),
  website: z.string().trim().max(200).optional().or(z.literal("").transform(() => undefined)),
});

/** Personal mailbox providers. Must match public.is_free_email_domain() in supabase/migrations/0006_freemail.sql.
 *  (lib/post-schema.test.ts fails if the two lists differ.)
 *   Nobody "owns" these domains: never match them to a company, never accept them as one. */
export const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "ymail.com", "icloud.com", "me.com",
  "mac.com", "proton.me", "protonmail.com", "pm.me", "aol.com", "gmx.com", "gmx.net", "mail.com", "zoho.com", "yandex.com", "hey.com",
  "fastmail.com", "tutanota.com", "qq.com", "163.com", "126.com", "naver.com", "rediffmail.com",
]);
export const isFreeMailDomain = (d: string) => FREE_MAIL.has(d.toLowerCase());

/** Parent domains of an email domain, most specific first: a.b.com -> [a.b.com, b.com]. Never a bare TLD. */
export function domainCandidates(domain: string): string[] {
  const parts = domain.toLowerCase().split(".");
  const out: string[] = [];
  for (let i = 0; i <= parts.length - 2; i++) out.push(parts.slice(i).join("."));
  return out.filter((d) => !FREE_MAIL.has(d));
}
