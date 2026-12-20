"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AppNavigationLink } from "@/components/layout/app-navigation-link";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveDeduction, type DeductionState } from "./actions";

export function DeductionForm({
  id,
  workers,
  initialWorker,
}: {
  id: string;
  workers: { id: string; label: string }[];
  initialWorker?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [worker, setWorker] = useState(initialWorker ?? "");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const [state, submit, pending] = useActionState<DeductionState, FormData>(
    async (_, data) => saveDeduction(id, data),
    {},
  );
  const dirty = Boolean(amount || reason || worker !== (initialWorker ?? ""));
  const errors = state.fieldErrors;
  const selected = workers.find((item) => item.id === worker);

  useEffect(() => {
    if (!dirty || pending) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, pending]);

  useEffect(() => {
    if (state.error || errors)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus();
  }, [state, errors]);

  return (
    <form
      ref={form}
      action={submit}
      autoComplete="off"
      data-unsaved-changes={dirty || pending ? "" : undefined}
      onSubmit={(event) => {
        if (!review) {
          event.preventDefault();
          setReview(true);
        } else setReview(false);
      }}
      className="bg-card text-card-foreground border-border rounded-lg border p-4 sm:p-6"
    >
      <fieldset disabled={pending} className="grid min-w-0 gap-5">
        {state.error ? (
          <p tabIndex={-1} role="alert" className="text-destructive text-sm">
            {state.error}
          </p>
        ) : null}
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="workerId">Staff member *</Label>
          <Select name="workerId" required value={worker} onValueChange={setWorker}>
            <SelectTrigger
              id="workerId"
              className="min-h-11 w-full min-w-0"
              aria-invalid={Boolean(errors?.workerId)}
              aria-describedby={errors?.workerId ? "worker-error" : undefined}
            >
              <SelectValue placeholder="Choose a staff member…" />
            </SelectTrigger>
            <SelectContent>
              {workers.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors?.workerId ? (
            <p id="worker-error" role="alert" className="text-destructive text-sm">
              {errors.workerId}
            </p>
          ) : null}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="amount">Amount to deduct (GHS) *</Label>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            required
            pattern="[0-9]+([.][0-9]{1,2})?"
            title="Enter an amount with up to two decimal places."
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            aria-invalid={Boolean(errors?.amount)}
            aria-describedby={errors?.amount ? "amount-error" : undefined}
            className="min-h-11 tabular-nums"
          />
          {errors?.amount ? (
            <p id="amount-error" role="alert" className="text-destructive text-sm">
              {errors.amount}
            </p>
          ) : null}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="reason">Reason *</Label>
          <Textarea
            id="reason"
            name="reason"
            maxLength={500}
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={Boolean(errors?.reason)}
            aria-describedby={errors?.reason ? "reason-error" : "reason-help"}
          />
          {errors?.reason ? (
            <p id="reason-error" role="alert" className="text-destructive text-sm">
              {errors.reason}
            </p>
          ) : (
            <p id="reason-help" className="text-muted-foreground text-sm">
              The staff member will see this reason in their deduction history.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" className="min-h-11">
            {pending ? "Saving…" : "Review deduction"}
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <AppNavigationLink href="/deductions">Cancel</AppNavigationLink>
          </Button>
        </div>
      </fieldset>
      <AlertDialog open={review} onOpenChange={setReview}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Record this deduction?</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              This adds GHS {amount.trim()} to the deductions for {selected?.label} today. Any
              automatic lateness deductions stay in place.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm wrap-anywhere whitespace-pre-wrap">{reason.trim()}</p>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <Button
              type="button"
              disabled={!selected || pending}
              onClick={() => form.current?.requestSubmit()}
            >
              Record deduction
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
