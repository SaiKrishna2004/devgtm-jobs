import { z } from "zod";
import { ANYWHERE, KNOWN_COUNTRIES } from "./countries";

export const INTENTS = ["seeker", "hirer", "both"] as const;
export type Intent = (typeof INTENTS)[number];
export const INTENT_LABELS: Record<Intent, string> = { seeker: "Find a job", hirer: "Hire", both: "Both" };

/** Same rule as the database CHECK (migration 0018): https://linkedin.com/... or https://www.linkedin.com/..., no spaces, at most 300 characters. */
export const LINKEDIN_RE = /^https:\/\/(www\.)?linkedin\.com\/[^\s]+$/i;
export const DELETE_PHRASE = "delete my account";
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

/** The countries the /welcome and /account forms offer: the same list the feed filter uses, without "Anywhere". Also enforced by the database (0019). */
export const PROFILE_COUNTRIES: string[] = [...KNOWN_COUNTRIES].filter((c) => c !== ANYWHERE).sort();
const COUNTRY_BY_LOWER = new Map(PROFILE_COUNTRIES.map((c) => [c.toLowerCase(), c]));

const optional = (max: number, msg: string) =>
  z.string().trim().max(max, msg).optional().or(z.literal("")).transform((v) => (v ? v : null));

export const profileSchema = z.object({
  full_name: z.string().trim().min(1, "Enter your name").max(120, "Keep your name under 120 characters"),
  intent: z.enum(INTENTS).optional().or(z.literal("")).transform((v) => (v ? v : null)),
  headline: optional(100, "Keep your title under 100 characters"),
  // One of the countries the feed filter offers, stored in its canonical spelling ("" or missing means not given).
  country: z.string().optional().transform((v) => (v ?? "").trim()).transform((v) => (v === "" ? null : COUNTRY_BY_LOWER.get(v.toLowerCase()) ?? v))
    .refine((v) => v === null || PROFILE_COUNTRIES.includes(v), "Choose a country from the list"),
  linkedin_url: z.string().trim().max(300, "That link is too long")
    .refine((v) => v === "" || LINKEDIN_RE.test(v), "Use your LinkedIn link, starting with https://linkedin.com/ or https://www.linkedin.com/")
    .optional().transform((v) => (v ? v : null)),
});
export type ProfileInput = z.infer<typeof profileSchema>;

/** "Ada Lovelace" -> "AL"; "ada@x.com" -> "A". Never empty. */
export function initials(name: string | null | undefined, email: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (email ?? "?").trim().charAt(0).toUpperCase() || "?";
}

/** The typed confirmation for deleting an account: the phrase, ignoring case and surrounding spaces. Nothing looser. */
export const confirmsDelete = (typed: unknown): boolean => typeof typed === "string" && typed.trim().toLowerCase() === DELETE_PHRASE;

/** The path of a user's default resume in the private 'profile-resumes' bucket. Always their own folder. */
export const resumePathFor = (uid: string) => `${uid}/resume.pdf`;

/** The first bytes of a real PDF. We trust the bytes, not the file name or declared type. */
export const looksLikePdf = (bytes: Uint8Array): boolean => bytes.length > 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
