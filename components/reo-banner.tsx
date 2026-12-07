import { ReoMark } from "@/components/reo-mark";
import { ReoLink } from "@/components/reo-link";

/** The brief's Reo banner copy, linked with its own utm_campaign so each placement can be told apart. */
export function ReoBanner({ campaign }: { campaign: "inline" | "tracker" }) {
  return (
    <ReoLink
      campaign={campaign}
      className="flex items-center gap-4 rounded-lg border border-brand/30 bg-brand-soft px-4 py-4 outline-none transition-colors hover:border-brand focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ReoMark height={29} />
      <span className="flex-1 text-[15px] font-medium">Landed your next role at a top tech company? Try Reo free to sell better.</span>
      <span className="shrink-0 text-sm font-medium text-brand">Try Reo free →</span>
    </ReoLink>
  );
}
