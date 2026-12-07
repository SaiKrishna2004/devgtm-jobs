import type { Salary } from "../facts";

/** One listing from an ATS, before classification. */
export type RawJob = {
  external_id: string;
  title: string;
  location: string | null;
  workplace_hint: string | null;   // ATS-provided remote/hybrid/onsite text
  posted_at: string | null;
  description_html: string;        // unsanitized, already un-escaped
  apply_url: string | null;
  salary: Salary | null;           // structured pay only; text fallback happens in ingest
};

export type AtsName = "ashby" | "greenhouse" | "lever" | "smartrecruiters" | "recruitee";
