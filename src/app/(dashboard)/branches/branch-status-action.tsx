"use client";

import { EllipsisVertical } from "lucide-react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { startTransition, useActionState, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { type BranchFormState, changeBranchStatus } from "./actions";

const menuItemClass =
  "focus:bg-accent focus:text-accent-foreground block cursor-pointer rounded-md px-3 py-2 outline-none data-disabled:pointer-events-none data-disabled:opacity-50";

export function BranchStatusAction({
  branchId,
  branchName,
  active,
  showMenu = false,
}: {
  branchId: string;
  branchName: string;
  active: boolean;
  showMenu?: boolean;
}) {
  const [state, submit, pending] = useActionState<BranchFormState>(
    changeBranchStatus.bind(null, branchId, active ? "INACTIVE" : "ACTIVE"),
    {},
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const confirmAfterMenuCloses = useRef(false);
  const error = state.error ? (
    <p role="alert" className="text-destructive text-sm">
      {state.error}
    </p>
  ) : null;

  return (
    <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
      {showMenu ? (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <Button
              ref={menuTrigger}
              variant="ghost"
              size="icon"
              aria-label={`Quick actions for ${branchName}`}
            >
              <EllipsisVertical aria-hidden="true" />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={4}
              collisionPadding={8}
              className="bg-popover text-popover-foreground border-border z-50 w-48 rounded-lg border p-1 text-left text-sm shadow-md"
              onCloseAutoFocus={(event) => {
                if (confirmAfterMenuCloses.current) {
                  event.preventDefault();
                  confirmAfterMenuCloses.current = false;
                  setConfirmOpen(true);
                }
              }}
            >
              <DropdownMenu.Item asChild className={menuItemClass}>
                <Link href={`/branches/${branchId}`}>Edit</Link>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className={menuItemClass}
                disabled={pending}
                onSelect={(event) => {
                  if (active) {
                    confirmAfterMenuCloses.current = true;
                  } else {
                    event.preventDefault();
                    startTransition(submit);
                  }
                }}
              >
                {active ? "Deactivate branch" : "Activate branch"}
              </DropdownMenu.Item>
              <div className="px-3 empty:hidden" aria-live="polite">
                {pending && !active ? "Activating…" : null}
                {!active ? error : null}
              </div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      ) : active ? (
        <AlertDialogTrigger asChild>
          <Button variant="destructive">Deactivate branch</Button>
        </AlertDialogTrigger>
      ) : (
        <form action={submit} className="space-y-2">
          <Button variant="outline" type="submit" disabled={pending}>
            {pending ? "Activating…" : "Activate branch"}
          </Button>
          {error}
        </form>
      )}
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          if (menuTrigger.current) {
            event.preventDefault();
            menuTrigger.current.focus();
          }
        }}
      >
        <form action={submit} className="space-y-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate {branchName}?</AlertDialogTitle>
            <AlertDialogDescription>
              This branch will stop accepting new operational records. Its history will remain
              available.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button variant="destructive" type="submit" disabled={pending}>
              {pending ? "Deactivating…" : "Deactivate branch"}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
