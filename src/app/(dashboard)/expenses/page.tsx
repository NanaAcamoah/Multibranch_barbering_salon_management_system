import { randomUUID } from "node:crypto";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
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
import { listExpenses, type ExpenseFilters } from "@/server/services/expenses";
import { reportDate } from "../dashboard/sales-report";
import { money, type SearchParams } from "../transactions/transaction-display";
import { ExpenseForm } from "./expense-form";

function expenseUrl(filters: ExpenseFilters, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ ...filters, ...extra }).toString();
  return "/expenses" + (query ? "?" + query : "");
}

async function Expenses({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const filters: ExpenseFilters = {};
  for (const key of ["category", "from", "to", "page"] as const) {
    const value = params[key];
    if (typeof value === "string" && value && value !== "all") filters[key] = value.slice(0, 100);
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
  const { owner, selected, categories, rows, invalidDates, page, hasNext } = data;
  const back = expenseUrl(filters);
  const active = categories.filter((item) => item.active).map(({ id, name }) => ({ id, name }));
  const canRecord = selected?.status === "ACTIVE";
  if (params.group) {
    if (!owner) notFound();
    const category = categories.find((item) => item.id === params.group);
    if (!category && params.group !== "new") notFound();
    const id = category?.id ?? randomUUID();
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader title={category ? "Edit expense category" : "Add expense category"} />
        <ExpenseForm
          key={id}
          back={back}
          action={{ kind: "category", id, version: category?.updatedAt.toISOString() ?? null }}
          category={category && { name: category.name, active: category.active }}
        />
      </div>
    );
  }
  if (editId || params.new === "1") {
    const original = editId ? rows[0] : undefined;
    const voiding = Boolean(params.void);
    if (!selected || !canRecord || (editId && !original) || (!voiding && !active.length))
      return (
        <div className="space-y-4">
          <PageHeader title="Expense unavailable" />
          <p>Check the selected branch, category and expense status.</p>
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
          {original
            ? " · " +
              reportDate(original.expenseDate) +
              " · " +
              money(original.amountPesewas) +
              " · " +
              original.description
            : null}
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
          categories={active}
          today={new Date().toISOString().slice(0, 10)}
        />
      </div>
    );
  }
  const names = new Map(categories.map((item) => [item.id, item.name]));
  const saved =
    params.saved === "category"
      ? "Category saved."
      : params.saved === "create"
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
          <div className="flex flex-wrap gap-3">
            {owner ? (
              <Button asChild variant={active.length ? "outline" : "default"} className="min-h-11">
                <Link href={expenseUrl(filters, { group: "new" })}>Add category</Link>
              </Button>
            ) : null}
            {canRecord && active.length ? (
              <Button asChild className="min-h-11">
                <Link href={expenseUrl(filters, { new: "1" })}>Record expense</Link>
              </Button>
            ) : null}
          </div>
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
      {!active.length ? (
        <p className="text-muted-foreground text-sm">
          {owner
            ? "Add or activate an expense category to start recording expenses."
            : "Ask the Super Admin to activate an expense category."}
        </p>
      ) : null}
      {owner && categories.length ? (
        <details>
          <summary className="text-primary w-fit cursor-pointer text-sm font-medium">
            Manage categories ({categories.length})
          </summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {categories.map((item) => (
              <Button
                key={item.id}
                asChild
                variant="outline"
                className="h-auto min-h-11 max-w-full wrap-anywhere whitespace-normal"
              >
                <Link href={expenseUrl(filters, { group: item.id })}>
                  {item.name}
                  {!item.active ? " · Inactive" : ""}
                </Link>
              </Button>
            ))}
          </div>
        </details>
      ) : null}
      <Form
        key={back}
        action="/expenses"
        scroll={false}
        className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="category">Category</Label>
          <Select name="category" defaultValue={filters.category ?? "all"}>
            <SelectTrigger id="category" className="min-h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {(["from", "to"] as const).map((key) => (
          <div key={key} className="grid min-w-0 gap-2">
            <Label htmlFor={key}>{key === "from" ? "From" : "To"}</Label>
            <Input
              type="date"
              id={key}
              name={key}
              defaultValue={filters[key]}
              className="min-h-11"
            />
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="outline" className="min-h-11">
            Apply filters
          </Button>
          <Button asChild variant="ghost" className="min-h-11">
            <Link href="/expenses">Reset</Link>
          </Button>
        </div>
      </Form>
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
                  <span className="font-semibold">{names.get(row.categoryId)}</span>
                  {row.voidReason ? (
                    <Badge
                      variant="secondary"
                      className="bg-status-neutral-bg text-status-neutral-fg"
                    >
                      Voided
                    </Badge>
                  ) : null}
                  {row.replacesId ? <Badge variant="secondary">Replacement</Badge> : null}
                </div>
                <p>{row.description}</p>
                <p className="text-muted-foreground">
                  {reportDate(row.expenseDate)} · {row.branch} · Recorded by{" "}
                  {row.recorder ?? "Super Admin"}
                </p>
                {row.receiptReference ? <p>Receipt {row.receiptReference}</p> : null}
                {row.voidReason ? <p>Reason for voiding — {row.voidReason}</p> : null}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3">
                <span className="font-semibold tabular-nums">{money(row.amountPesewas)}</span>
                {canRecord && !row.voidReason ? (
                  <>
                    {active.length ? (
                      <Button asChild variant="outline" className="min-h-11">
                        <Link href={expenseUrl(filters, { correct: row.id })}>Correct</Link>
                      </Button>
                    ) : null}
                    <Button asChild variant="ghost" className="text-destructive min-h-11">
                      <Link href={expenseUrl(filters, { void: row.id })}>Void</Link>
                    </Button>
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
