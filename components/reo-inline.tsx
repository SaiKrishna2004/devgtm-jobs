import Image from "next/image";
import { REO_URL } from "@/lib/format";

export function ReoInline() {
  return (
    <li className="my-2">
      <a
        href={REO_URL("inline")}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-4 rounded-lg border border-brand/30 bg-brand-soft px-4 py-4 outline-none transition-colors hover:border-brand focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Image src="/reo-mark.svg" alt="" width={26} height={29} />
        <span className="flex-1 text-[15px] font-medium">Landed your next role at a top tech company? Try Reo free to sell better.</span>
        <span className="shrink-0 text-sm font-medium text-brand">Try Reo free →</span>
      </a>
    </li>
  );
}
