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
import { saveExpense, type ExpenseAction, type ExpenseState } from "./actions";

type Props = {
  action: ExpenseAction;
  back: string;
  categories?: { id: string; name: string }[];
  today?: string;
  category?: { name: string; active: boolean };
  original?: {
    categoryId: string;
    amountPesewas: number;
    expenseDate: string;
    description: string;
    receiptReference: string | null;
  };
};

export function ExpenseForm({ action, back, categories, today, category, original }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(category?.name ?? "");
  const [active, setActive] = useState(category?.active ?? true);
  const [categoryId, setCategoryId] = useState(
    categories?.find((item) => item.id === original?.categoryId)?.id ?? "",
  );
  const [amount, setAmount] = useState(original ? (original.amountPesewas / 100).toFixed(2) : "");
  const [expenseDate, setDate] = useState(original?.expenseDate ?? today ?? "");
  const [description, setDescription] = useState(original?.description ?? "");
  const [receipt, setReceipt] = useState(original?.receiptReference ?? "");
  const [reason, setReason] = useState("");
  const [state, submit, pending] = useActionState<ExpenseState, FormData>(
    async (_, data) => saveExpense(action, data),
    {},
  );
  const voiding = action.kind === "void";
  const review = voiding || action.kind === "correct";
  const submitLabel = voiding
    ? "Void expense"
    : review
      ? "Replace expense"
      : action.kind === "category"
        ? "Save category"
        : "Record expense";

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
    if (state.error || state.fieldErrors)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus();
  }, [state]);

  function field(id: string) {
    const invalid = Boolean(state.fieldErrors?.[id]);
    return {
      id,
      name: id,
      "aria-invalid": invalid,
      "aria-describedby": invalid ? id + "-error" : undefined,
    };
  }
  function error(id: string) {
    const message = state.fieldErrors?.[id];
    return message ? (
      <p id={id + "-error"} role="alert" className="text-destructive text-sm">
        {message}
      </p>
    ) : null;
  }

  return (
    <form
      ref={form}
      action={submit}
      autoComplete="off"
      data-unsaved-changes={dirty || pending ? "" : undefined}
      onChange={() => setDirty(true)}
      onSubmit={(event) => {
        if (review && !confirming) {
          event.preventDefault();
          setConfirming(true);
        } else setConfirming(false);
      }}
      className="bg-card text-card-foreground border-border rounded-lg border p-4 sm:p-6"
    >
      <fieldset disabled={pending} className="grid min-w-0 gap-5">
        {state.error ? (
          <p role="alert" tabIndex={-1} className="text-destructive text-sm">
            {state.error}
          </p>
        ) : null}
        {action.kind === "category" ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor="name">Category name *</Label>
              <Input
                {...field("name")}
                required
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="min-h-11"
              />
              {error("name")}
            </div>
            <Label className="min-h-11 cursor-pointer gap-3">
              <input
                type="checkbox"
                name="active"
                className="accent-primary size-4"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
              />
              Available for new expenses
            </Label>
          </>
        ) : !voiding ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor="categoryId">Category *</Label>
              <Select
                name="categoryId"
                required
                value={categoryId}
                onValueChange={(value) => {
                  setCategoryId(value);
                  setDirty(true);
                }}
              >
                <SelectTrigger
                  id="categoryId"
                  aria-invalid={Boolean(state.fieldErrors?.categoryId)}
                  aria-describedby={state.fieldErrors?.categoryId ? "categoryId-error" : undefined}
                  className="min-h-11 w-full min-w-0"
                >
                  <SelectValue placeholder="Choose a category…" />
                </SelectTrigger>
                <SelectContent>
                  {categories?.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {error("categoryId")}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid min-w-0 content-start gap-2">
                <Label htmlFor="amount">Amount (GHS) *</Label>
                <Input
                  {...field("amount")}
                  required
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="min-h-11 tabular-nums"
                />
                {error("amount")}
              </div>
              <div className="grid min-w-0 content-start gap-2">
                <Label htmlFor="expenseDate">Expense date *</Label>
                <Input
                  {...field("expenseDate")}
                  required
                  type="date"
                  value={expenseDate}
                  onChange={(event) => setDate(event.target.value)}
                  className="min-h-11"
                />
                {error("expenseDate")}
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="description">Description *</Label>
              <Textarea
                {...field("description")}
                required
                maxLength={500}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
              {error("description")}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="receiptReference">Receipt reference (optional)</Label>
              <Input
                {...field("receiptReference")}
                maxLength={120}
                value={receipt}
                onChange={(event) => setReceipt(event.target.value)}
                className="min-h-11"
              />
              {error("receiptReference")}
            </div>
          </>
        ) : null}
        {review ? (
          <div className="grid gap-2">
            <Label htmlFor="reason">Reason for {voiding ? "voiding" : "correction"} *</Label>
            <Textarea
              {...field("reason")}
              required
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            {error("reason")}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant={voiding ? "destructive" : "default"} className="min-h-11">
            {pending ? "Saving…" : review ? "Review changes" : submitLabel}
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <AppNavigationLink href={back}>Cancel</AppNavigationLink>
          </Button>
        </div>
      </fieldset>
      {review ? (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle>{submitLabel}?</AlertDialogTitle>
              <AlertDialogDescription>
                The original expense will remain in history and be excluded from totals.{" "}
                {voiding ? "You cannot undo this action." : "Only the replacement will count."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <p className="text-sm wrap-anywhere tabular-nums">
              {description} · GHS {amount} · {expenseDate}
            </p>
            <p className="text-muted-foreground text-sm wrap-anywhere">{reason}</p>
            <AlertDialogFooter>
              <AlertDialogCancel>Go back</AlertDialogCancel>
              <Button
                type="button"
                variant="destructive"
                onClick={() => form.current?.requestSubmit()}
              >
                {submitLabel}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </form>
  );
}
