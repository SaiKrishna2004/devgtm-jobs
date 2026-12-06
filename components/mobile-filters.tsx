"use client";

import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { FilterControls } from "@/components/filter-controls";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { Feed, Filters } from "@/lib/jobs";
import { activeCount, CLEARED, href } from "@/lib/url";

/** "Filters (2)" opens a bottom sheet. The page re-renders as boxes are ticked, so "Show N roles" is the live count. */
export function MobileFilters({ f, facets, total }: { f: Filters; facets: Feed["facets"]; total: number }) {
  const router = useRouter();
  const n = activeCount(f);
  return (
    <Sheet>
      <SheetTrigger className="flex h-11 items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring lg:hidden">
        <SlidersHorizontal className="size-4" aria-hidden />
        Filters{n > 0 ? ` (${n})` : ""}
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[88svh] gap-0 rounded-t-2xl p-0">
        <SheetHeader className="px-4 pb-2 pt-4">
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription className="sr-only">Pick filters. The button at the bottom shows how many roles match.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <FilterControls f={f} facets={facets} idPrefix="m" />
        </div>
        <div className="flex items-center gap-3 border-t bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {n > 0 && (
            <button type="button" onClick={() => router.push(href(f, CLEARED), { scroll: false })} className="h-11 min-w-11 whitespace-nowrap rounded-lg px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
              Clear all
            </button>
          )}
          <SheetClose className="h-11 flex-1 rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" data-testid="show-roles">
            {total === 0 ? "No roles match" : `Show ${total.toLocaleString("en-US")} role${total === 1 ? "" : "s"}`}
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
