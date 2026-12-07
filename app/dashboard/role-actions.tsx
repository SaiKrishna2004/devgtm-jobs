"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { useToast } from "@/components/toaster";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { closeJob, reopenJob } from "./actions";

export type RoleStatus = "live" | "pending" | "closed" | "rejected";

/** The per-role menu: View, Edit, Applicants, Close or Reopen. Close asks first and offers Undo. */
export function RoleActions({ id, title, status, href }: { id: string; title: string; status: RoleStatus; href: string }) {
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, start] = useTransition();

  const reopen = () =>
    start(async () => {
      const r = await reopenJob(id);
      if (!r.ok) return toast({ title: r.limited ? "Too many changes this hour" : "Couldn't reopen the role", description: r.limited ? "Please try again later." : "Please try again.", variant: "error" });
      toast({ title: r.status === "live" ? "Role reopened" : "Role reopened, in review", description: r.status === "live" ? "It is live again." : "It goes live after review." });
      router.refresh();
    });

  const close = () =>
    start(async () => {
      const r = await closeJob(id);
      if (!r.ok) return toast({ title: r.limited ? "Too many changes this hour" : "Couldn't close the role", description: r.limited ? "Please try again later." : "Please try again.", variant: "error" });
      toast({ title: "Role closed", action: { label: "Undo", onClick: () => reopen() } });
      router.refresh();
    });

  const item = "min-h-11 cursor-pointer md:min-h-0";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Actions for ${title}`}
          disabled={busy}
          className="flex size-11 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:size-9"
        >
          <MoreHorizontal className="size-5" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6}>
          {status === "live" && <DropdownMenuItem asChild className={item}><Link href={href}>View</Link></DropdownMenuItem>}
          {status !== "rejected" && <DropdownMenuItem asChild className={item}><Link href={`/dashboard/jobs/${id}/edit`}>Edit</Link></DropdownMenuItem>}
          <DropdownMenuItem asChild className={item}><Link href={`/dashboard/jobs/${id}/applicants`}>Applicants</Link></DropdownMenuItem>
          {(status === "live" || status === "pending" || status === "closed") && <DropdownMenuSeparator />}
          {(status === "live" || status === "pending") && <DropdownMenuItem className={item} onSelect={() => setConfirm(true)}>Close</DropdownMenuItem>}
          {status === "closed" && <DropdownMenuItem className={item} onSelect={() => reopen()}>Reopen</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogTitle>Close &lsquo;{title}&rsquo;?</AlertDialogTitle>
          <AlertDialogDescription>It leaves the public board. You can reopen it.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction tone="destructive" onClick={close}>Close role</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
