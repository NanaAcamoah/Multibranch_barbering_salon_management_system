"use client";

import { Eye, Pencil, Trash2, UserRoundMinus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useTransition } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { WorkerRole } from "@/server/services/workers";
import { deactivateStaffMember, removeWorker, type WorkerFormState } from "./actions";

type Worker = { id: string; name: string };

export function StaffDirectoryActions({ role }: { role?: WorkerRole }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function selectRole(value: string) {
    const destination =
      value === "BARBER"
        ? "/barbers"
        : value === "MANAGER" || value === "CASHIER"
          ? `/workers?role=${value}`
          : "/workers";
    startTransition(() => router.replace(destination, { scroll: false }));
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
      <Select value={role ?? "all"} onValueChange={selectRole} disabled={pending}>
        <SelectTrigger aria-label="Filter by role" className="min-h-11 w-full sm:w-52">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All staff</SelectItem>
          <SelectItem value="BARBER">Barbers only</SelectItem>
          <SelectItem value="MANAGER">Branch managers only</SelectItem>
          <SelectItem value="CASHIER">Cashiers only</SelectItem>
        </SelectContent>
      </Select>
      <Button asChild className="min-h-11 w-full sm:w-auto">
        <Link href="/workers/new">Enroll staff</Link>
      </Button>
      <span role="status" className="sr-only">
        {pending && "Loading staff…"}
      </span>
    </div>
  );
}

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
