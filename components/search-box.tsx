"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";

/** Search stored in ?q=. Pressing "/" focuses it. Debounced so typing feels instant without a request per key. */
export function SearchBox({ initial }: { initial: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const first = useRef(true);
  const [short, setShort] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setShort(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => setV(initial), [initial]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "/" && !(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable))) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const id = setTimeout(() => {
      const p = new URLSearchParams(sp.toString());
      if (v.trim()) p.set("q", v.trim());
      else p.delete("q");
      p.delete("page");
      const s = p.toString();
      router.replace(s ? `/?${s}` : "/", { scroll: false });
    }, 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  return (
    <form role="search" onSubmit={(e) => e.preventDefault()} className="relative">
      <label htmlFor="q" className="sr-only">Search roles, companies or locations</label>
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        id="q"
        ref={ref}
        type="search"
        value={v}
        onChange={(e) => setV(e.target.value)}
        maxLength={100}
        placeholder={short ? "Search roles or companies" : "Search roles, companies, locations"}
        className="h-11 w-full rounded-lg border bg-background pl-9 pr-10 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
      />
      <kbd aria-hidden className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border px-1.5 font-mono text-[11px] text-muted-foreground sm:block">/</kbd>
    </form>
  );
}
