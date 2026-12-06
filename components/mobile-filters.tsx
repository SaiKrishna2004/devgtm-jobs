"use client";
import { SlidersHorizontal } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function MobileFilters({ active, children }: { active: number; children: React.ReactNode }) {
  return (
    <Sheet>
      <SheetTrigger className="flex h-11 items-center gap-2 rounded-lg border px-3 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring lg:hidden">
        <SlidersHorizontal className="size-4" aria-hidden />
        Filters{active > 0 && <span className="rounded-full bg-brand px-1.5 font-mono text-xs text-brand-foreground">{active}</span>}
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
