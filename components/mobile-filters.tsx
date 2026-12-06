"use client";
import { SlidersHorizontal } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function MobileFilters({ active, children }: { active: number; children: React.ReactNode }) {
  return (
    <Sheet>
      <SheetTrigger aria-label="Filters" className="relative flex h-11 items-center gap-2 rounded-lg border px-3.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring lg:hidden">
        <SlidersHorizontal className="size-4" aria-hidden />
        <span className="hidden sm:inline">Filters</span>
        {active > 0 && <span className="absolute -right-1.5 -top-1.5 rounded-full bg-brand px-1.5 font-mono text-[11px] text-brand-foreground sm:static">{active}</span>}
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[85svh] overflow-y-auto rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Results update as you pick.</SheetDescription>
        </SheetHeader>
        <div className="py-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
