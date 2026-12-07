"use client";

import * as React from "react";
import { AlertDialog as Primitive } from "radix-ui";
import { cn } from "@/lib/utils";

/** shadcn-style AlertDialog. Radix focuses the Cancel button first, so Enter never confirms by accident. */
const AlertDialog = Primitive.Root;

function AlertDialogContent({ className, children, ...props }: React.ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <Primitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-background p-5 shadow-lg",
          className,
        )}
        {...props}
      >
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}

const AlertDialogTitle = ({ className, ...p }: React.ComponentProps<typeof Primitive.Title>) => <Primitive.Title className={cn("text-base font-semibold", className)} {...p} />;
const AlertDialogDescription = ({ className, ...p }: React.ComponentProps<typeof Primitive.Description>) => <Primitive.Description className={cn("text-sm text-muted-foreground", className)} {...p} />;
const AlertDialogFooter = ({ className, ...p }: React.ComponentProps<"div">) => <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...p} />;
const btn = "inline-flex h-11 items-center justify-center rounded-lg px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 sm:h-10";
const AlertDialogCancel = ({ className, ...p }: React.ComponentProps<typeof Primitive.Cancel>) => <Primitive.Cancel className={cn(btn, "border border-input bg-background hover:bg-accent", className)} {...p} />;
/** Confirm button: brand for ordinary confirmations, red (tone="destructive") for anything that closes, removes, rejects or withdraws. White on red-700/600 is 5:1+ in both themes. */
const AlertDialogAction = ({ className, tone = "primary", ...p }: React.ComponentProps<typeof Primitive.Action> & { tone?: "primary" | "destructive" }) => (
  <Primitive.Action
    className={cn(btn, tone === "destructive" ? "bg-red-700 text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-700" : "bg-brand text-brand-foreground hover:opacity-90", className)}
    {...p}
  />
);

export { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction };
