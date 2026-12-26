"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function ApprovalButton({
  label,
  description,
  saveAction,
}: {
  label: string;
  description: string;
  saveAction: () => Promise<{ error: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(async () => saveAction(), { error: "" });
  return (
    <>
      <Button className="min-h-11" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{label}?</AlertDialogTitle>
            <AlertDialogDescription>
              {description} This records deductions permanently. No payment will be recorded.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {state.error && (
            <p role="alert" className="text-destructive text-sm">
              {state.error}
            </p>
          )}
          <form action={submit}>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Go back</AlertDialogCancel>
              <Button type="submit" disabled={pending}>
                {pending ? "Approving…" : "Confirm approval"}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
