"use client";

import type { ComponentProps } from "react";
import { REO_URL } from "@/lib/format";
import { logBannerClick } from "@/app/banner-actions";

type Campaign = "header" | "inline" | "tracker" | "about";

/** A link to reo.dev with its utm_campaign. The href is the real destination (works without JavaScript); the click is also counted on the server. */
export function ReoLink({ campaign, children, ...rest }: { campaign: Campaign } & Omit<ComponentProps<"a">, "href" | "target" | "rel">) {
  return (
    <a {...rest} href={REO_URL(campaign)} target="_blank" rel="noopener noreferrer" onClick={() => { void logBannerClick(campaign); }}>
      {children}
    </a>
  );
}
