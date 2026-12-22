"use client";

import { Eye, Pencil, Trash2, UserRoundMinus } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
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
import { deactivateStaffMember, removeWorker, type WorkerFormState } from "./actions";

type Worker = { id: string; name: string };

export function WorkerActions({ id, name }: Worker) {
  return (
    <div className="flex justify-end">
      <Button asChild variant="ghost" size="icon" title="View staff profile">
        <Link href={`/workers/${id}`} aria-label={`View ${name}`}>
          <Eye aria-hidden="true" />
        </Link>
      </Button>
      <Button asChild variant="ghost" size="icon" title="Edit staff member">
        <Link href={`/workers/${id}/edit`} aria-label={`Edit ${name}`}>
          <Pencil aria-hidden="true" />
        </Link>
      </Button>
      <WorkerConfirmation id={id} name={name} action="deactivate" />
      <WorkerConfirmation id={id} name={name} action="delete" />
    </div>
  );
}

function WorkerConfirmation({ id, name, action }: Worker & { action: "deactivate" | "delete" }) {
  const deactivating = action === "deactivate";
  const label = deactivating ? "Deactivate" : "Delete";
  const [state, submit, pending] = useActionState<WorkerFormState, FormData>(
    (deactivating ? deactivateStaffMember : removeWorker).bind(null, id),
    {},
  );
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          title={`${label} staff member`}
          aria-label={`${label} ${name}`}
          className={deactivating ? undefined : "text-destructive hover:text-destructive"}
        >
          {deactivating ? <UserRoundMinus aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <form action={submit} className="space-y-4">
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">
              {label} {name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deactivating
                ? "This blocks access to the app, ends all current branch assignments and removes this person from the active staff lists. Sales, attendance, deductions and audit history are preserved."
                : "This permanently deletes the local account, profile and branch assignments. The audit log keeps a record of the deletion. If this person has linked records, use Deactivate instead."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {state.error && (
            <p role="alert" className="text-destructive text-sm">
              {state.error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending ? (deactivating ? "Deactivating…" : "Deleting…") : `${label} staff member`}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
