"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

/** Search stored in ?q=. Pressing "/" focuses it. Debounced so typing feels instant without a request per key. */
export function SearchBox({ initial }: { initial: string }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);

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
    // Nothing to do when the box already matches the URL (first render, React strict-mode re-run, or the URL
    // changed under us, e.g. a chip removed the search). This also stops a stale timer from undoing a filter click.
    if (v.trim() === initial) return;
    const id = setTimeout(() => {
      // Read the URL at fire time, not a render-time copy, so filters picked in the last 250 ms are kept.
      const p = new URLSearchParams(window.location.search);
      if (v.trim()) p.set("q", v.trim());
      else p.delete("q");
      p.delete("page");
      const s = p.toString();
      router.replace(s ? `/?${s}` : "/", { scroll: false });
    }, 250);
    return () => clearTimeout(id);
  }, [v, initial, router]);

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
        placeholder=" "
        className="peer h-11 w-full rounded-lg border bg-background pl-9 pr-10 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <span aria-hidden className="pointer-events-none absolute left-9 top-1/2 -translate-y-1/2 truncate text-[15px] text-muted-foreground peer-[:not(:placeholder-shown)]:hidden">
        <span className="sm:hidden">Search roles</span>
        <span className="hidden sm:inline">Search roles, companies, locations</span>
      </span>
      <kbd aria-hidden className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border px-1.5 font-mono text-[11px] text-muted-foreground sm:block">/</kbd>
    </form>
  );
}
