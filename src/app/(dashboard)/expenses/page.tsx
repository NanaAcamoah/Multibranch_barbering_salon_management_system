import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listExpenses, type ExpenseFilters } from "@/server/services/expenses";
import { formatPesewas, reportDate } from "../dashboard/sales-report";
import { money, type SearchParams } from "../transactions/transaction-display";
import { ExpenseFilterForm, ExpenseForm } from "./expense-form";

function expenseUrl(filters: ExpenseFilters, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ ...filters, ...extra }).toString();
  return "/expenses" + (query ? "?" + query : "");
}

async function Expenses({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const filters: ExpenseFilters = {};
  for (const key of ["search", "from", "to", "page"] as const) {
    const value = params[key];
    if (typeof value === "string" && value) filters[key] = value.slice(0, 100);
  }
  const editId = params.correct ?? params.void;
  if (editId !== undefined && (typeof editId !== "string" || !editId)) notFound();
  const data = await listExpenses(filters, editId);
  if (!data)
    return (
      <>
        <PageHeader title="Expenses" />
        <p>Contact the Super Admin for an active branch assignment.</p>
      </>
    );
  const { selected, cashier, today, canVoid, rows, summary, invalidDates, page, hasNext } = data;
  if (params.void && !canVoid) notFound();
  if (cashier) {
    delete filters.from;
    delete filters.to;
  }
  const back = expenseUrl(filters);
  const canRecord = selected?.status === "ACTIVE";
  if (editId || params.new === "1") {
    const original = editId ? rows[0] : undefined;
    const voiding = Boolean(params.void);
    if (!selected || !canRecord || (editId && !original))
      return (
        <div className="space-y-4">
          <PageHeader title="Expense unavailable" />
          <p>Check the selected branch and expense status.</p>
          <Button asChild>
            <Link href={back}>Back to expenses</Link>
          </Button>
        </div>
      );
    const branchId = selected.id;
    const id = randomUUID();
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader
          title={voiding ? "Void expense" : original ? "Correct expense" : "Record expense"}
        />
        <p className="text-muted-foreground text-sm wrap-anywhere">
          {selected.name} ({selected.code})
          {original ? " · " + money(original.amountPesewas) + " · " + original.title : null}
        </p>
        <ExpenseForm
          key={branchId + (editId ?? "new") + (voiding ? "void" : "")}
          back={back}
          action={
            original
              ? voiding
                ? { kind: "void", branchId, originalId: original.id }
                : { kind: "correct", branchId, originalId: original.id, id }
              : { kind: "create", branchId, id }
          }
          original={original}
        />
      </div>
    );
  }
  const saved =
    params.saved === "create"
      ? "Expense recorded."
      : params.saved === "correct"
        ? "Expense corrected."
        : params.saved === "void"
          ? "Expense voided."
          : null;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        actions={
          canRecord ? (
            <Button asChild className="min-h-11">
              <Link href={expenseUrl(filters, { new: "1" })}>Record expense</Link>
            </Button>
          ) : undefined
        }
      />
      {saved ? (
        <p role="status" className="text-status-success-fg text-sm">
          {saved}
        </p>
      ) : null}
      {!canRecord ? (
        <p className="text-muted-foreground text-sm">
          Select an active branch above to record or change expenses.
        </p>
      ) : null}
      {cashier ? (
        <p className="text-muted-foreground text-sm">
          Today in Ghana · {reportDate(today)}. You can correct expenses you recorded today.
        </p>
      ) : null}
      <ExpenseFilterForm
        key={data.owner ? "admin" : back}
        live={data.owner}
        cashier={cashier}
        filters={filters}
      />
      {summary && !invalidDates ? (
        <div role="status" className="flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
          <h2 className="text-lg font-semibold">Total expenses · {formatPesewas(summary.total)}</h2>
          <span className="text-muted-foreground text-sm">
            {summary.count} valid {summary.count === 1 ? "expense" : "expenses"}
          </span>
        </div>
      ) : null}
      {invalidDates ? (
        <p role="alert" className="text-destructive text-sm">
          Enter valid dates in chronological order.
        </p>
      ) : !rows.length ? (
        <p className="text-muted-foreground text-sm">
          {Object.keys(filters).length
            ? "No expenses match these filters."
            : "No expenses recorded here yet."}
        </p>
      ) : (
        <ul className="bg-card border-border divide-border divide-y rounded-lg border">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-4 p-4 text-sm"
            >
              <div className="min-w-0 flex-1 basis-60 space-y-1.5 wrap-anywhere">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{row.title}</span>
                  {row.voidReason ? (
                    <Badge
                      variant="secondary"
                      className="bg-status-neutral-bg text-status-neutral-fg"
                    >
                      {row.corrected ? "Corrected" : "Voided"}
                    </Badge>
                  ) : null}
                  {row.replacesId ? <Badge variant="secondary">Replacement</Badge> : null}
                </div>
                {row.description ? <p>{row.description}</p> : null}
                <p className="text-muted-foreground">
                  {reportDate(row.expenseDate)} · {row.branch} · Recorded by{" "}
                  {row.recorder ?? "Super Admin"}
                </p>
                {row.receiptReference ? <p>Receipt {row.receiptReference}</p> : null}
                {row.voidReason ? (
                  <p>
                    Reason for {row.corrected ? "correction" : "voiding"} — {row.voidReason}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3">
                <span className="font-semibold tabular-nums">
                  {row.voidReason ? <s>{money(row.amountPesewas)}</s> : money(row.amountPesewas)}
                </span>
                {canRecord && !row.voidReason ? (
                  <>
                    {row.canCorrect ? (
                      <Button asChild variant="outline" className="min-h-11">
                        <Link href={expenseUrl(filters, { correct: row.id })}>Correct</Link>
                      </Button>
                    ) : null}
                    {canVoid ? (
                      <Button asChild variant="ghost" className="text-destructive min-h-11">
                        <Link href={expenseUrl(filters, { void: row.id })}>Void</Link>
                      </Button>
                    ) : null}
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {page > 1 || hasNext ? (
        <nav aria-label="Expense pages" className="flex flex-wrap items-center gap-3">
          {page > 1 ? (
            <Button asChild variant="outline">
              <Link href={expenseUrl(filters, { page: String(page - 1) })}>Previous</Link>
            </Button>
          ) : null}
          <span className="text-sm">Page {page}</span>
          {hasNext ? (
            <Button asChild variant="outline">
              <Link href={expenseUrl(filters, { page: String(page + 1) })}>Next</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

export default function ExpensesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground text-sm">
          Loading expenses…
        </p>
      }
    >
      <Expenses searchParams={searchParams} />
    </Suspense>
  );
}
