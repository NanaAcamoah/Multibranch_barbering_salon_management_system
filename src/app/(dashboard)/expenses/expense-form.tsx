"use client";

import Form from "next/form";
import Link from "next/link";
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
import { Textarea } from "@/components/ui/textarea";
import type { ExpenseFilters } from "@/server/services/expenses";
import { findExpenseTitles, saveExpense, type ExpenseAction, type ExpenseState } from "./actions";

type Props = {
  action: ExpenseAction;
  back: string;
  original?: {
    title: string;
    amountPesewas: number;
    description: string | null;
    receiptReference: string | null;
  };
};

export function ExpenseForm({ action, back, original }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [title, setTitle] = useState(original?.title ?? "");
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [amount, setAmount] = useState(original ? (original.amountPesewas / 100).toFixed(2) : "");
  const [description, setDescription] = useState(original?.description ?? "");
  const [receipt, setReceipt] = useState(original?.receiptReference ?? "");
  const [reason, setReason] = useState("");
  const [state, submit, pending] = useActionState<ExpenseState, FormData>(
    async (_, data) => saveExpense(action, data),
    {},
  );
  const voiding = action.kind === "void";
  const review = voiding || action.kind === "correct";
  const submitLabel = voiding ? "Void expense" : review ? "Replace expense" : "Record expense";

  useEffect(() => {
    if (!query) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const matches = await findExpenseTitles(action.branchId, query);
        if (active) setSuggestions(matches);
      } catch {
        // A lookup failure should never prevent free-text entry.
        if (active) setSuggestions([]);
      }
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [action.branchId, query]);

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
        {!voiding ? (
          <>
            <p className="text-muted-foreground text-sm">
              Record staff pay in Payroll. Entering salaries, commissions or bonuses here can count
              the same cost twice.
            </p>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="title">Title *</Label>
              <Input
                {...field("title")}
                required
                maxLength={100}
                value={title}
                placeholder="Electricity prepaid…"
                onChange={(event) => {
                  setTitle(event.target.value);
                  setQuery(event.target.value);
                  setSuggestions([]);
                }}
                className="min-h-11"
              />
              {error("title")}
              {suggestions.length ? (
                <div
                  role="group"
                  aria-label="Suggested titles"
                  className="flex min-w-0 flex-wrap gap-2"
                >
                  {suggestions.map((suggestion) => (
                    <Button
                      key={suggestion}
                      type="button"
                      variant="outline"
                      className="h-auto min-h-11 max-w-full wrap-anywhere whitespace-normal"
                      onClick={() => {
                        setTitle(suggestion);
                        setQuery("");
                        setSuggestions([]);
                        form.current?.querySelector<HTMLInputElement>("#amount")?.focus();
                      }}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="grid min-w-0 gap-2">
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
            <div className="grid gap-2">
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                {...field("description")}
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
          <AlertDialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain">
            <AlertDialogHeader>
              <AlertDialogTitle>{submitLabel}?</AlertDialogTitle>
              <AlertDialogDescription>
                The original expense will remain in history and be excluded from totals.{" "}
                {voiding ? "You cannot undo this action." : "Only the replacement will count."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <p className="text-sm wrap-anywhere tabular-nums">
              {title} · GHS {amount}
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

export function ExpenseFilterForm({
  live,
  cashier,
  filters,
}: {
  live: boolean;
  cashier: boolean;
  filters: ExpenseFilters;
}) {
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);

  function cancelSearch() {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }

  useEffect(() => cancelSearch, []);

  function scheduleSearch() {
    cancelSearch();
    timer.current = window.setTimeout(() => form.current?.requestSubmit(), 300);
  }

  return (
    <Form
      ref={form}
      replace={live}
      onSubmit={cancelSearch}
      action="/expenses"
      scroll={false}
      className={
        cashier
          ? "grid items-end gap-4 sm:grid-cols-[1fr_auto]"
          : "grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-4"
      }
    >
      <div className="grid min-w-0 gap-2">
        <Label htmlFor="search">Search expenses</Label>
        <Input
          id="search"
          name="search"
          type="search"
          placeholder="Title or description…"
          defaultValue={filters.search ?? ""}
          onChange={live ? scheduleSearch : undefined}
          autoComplete="off"
          maxLength={100}
          className="min-h-11"
        />
      </div>
      {!cashier &&
        (["from", "to"] as const).map((key) => (
          <div key={key} className="grid min-w-0 gap-2">
            <Label htmlFor={key}>{key === "from" ? "From" : "To"}</Label>
            <Input
              type="date"
              id={key}
              name={key}
              defaultValue={filters[key] ?? ""}
              className="min-h-11"
            />
          </div>
        ))}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" className="min-h-11">
          Apply filters
        </Button>
        <Button asChild variant="ghost" className="min-h-11">
          <Link
            href="/expenses"
            onNavigate={() => {
              cancelSearch();
              form.current?.reset();
            }}
          >
            Reset
          </Link>
        </Button>
      </div>
    </Form>
  );
}
