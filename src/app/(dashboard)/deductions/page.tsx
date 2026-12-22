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
import {
  listDeductionWorkers,
  listDeductions,
  type DeductionFilters,
} from "@/server/services/deductions";
import { formatPesewas, reportDate } from "../dashboard/sales-report";
import { money, type SearchParams } from "../transactions/transaction-display";
import { formatWorkerId } from "../workers/worker-id";
import { DeductionForm } from "./deduction-form";

function workerLabel(worker: { name: string; initials: string; number: number }) {
  return worker.name + " · " + formatWorkerId(worker.initials, worker.number);
}

const changeTime = new Intl.DateTimeFormat("en-GH", {
  timeZone: "Africa/Accra",
  dateStyle: "medium",
  timeStyle: "short",
});

async function Deductions({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (params.new === "1") {
    const workers = (await listDeductionWorkers()).map((worker) => ({
      id: worker.id,
      label: workerLabel(worker),
    }));
    const initialWorker = workers.find((worker) => worker.id === params.worker)?.id;
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader title="Add deduction" />
        <p className="text-muted-foreground text-sm">
          The deduction takes effect today, Ghana time. Automatic lateness deductions stay in place.
        </p>
        {workers.length ? (
          <DeductionForm
            key={initialWorker ?? "new"}
            action={{ kind: "create", id: randomUUID() }}
            workers={workers}
            initialWorker={initialWorker}
          />
        ) : (
          <div className="space-y-4">
            <p>No active staff members are available.</p>
            <Button asChild variant="outline">
              <Link href="/workers">View staff</Link>
            </Button>
          </div>
        )}
      </div>
    );
  }
  const filters: DeductionFilters = {};
  for (const key of ["worker", "from", "to", "page"] as const) {
    const value = params[key];
    if (typeof value === "string" && value && value !== "all") filters[key] = value.slice(0, 100);
  }
  const editId = params.correct ?? params.void;
  if (editId !== undefined) {
    if (
      typeof editId !== "string" ||
      !editId ||
      (params.correct !== undefined && params.void !== undefined)
    )
      notFound();
    const { owner, rows } = await listDeductions({}, editId);
    if (!owner) notFound();
    const original = rows[0];
    const back = "/deductions?" + new URLSearchParams(filters);
    const voiding = params.void !== undefined;
    if (!original)
      return (
        <div className="space-y-4">
          <PageHeader title="Deduction unavailable" />
          <p>This entry may have been corrected or voided already.</p>
          <Button asChild>
            <Link href={back}>Back to deductions</Link>
          </Button>
        </div>
      );
    const label = workerLabel(original.worker);
    const date = reportDate(original.effectiveDate);
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader title={voiding ? "Void deduction" : "Correct deduction"} />
        <div className="space-y-1 text-sm wrap-anywhere">
          <p className="font-semibold">
            {label} · {date}
          </p>
          <p>
            {money(original.amountPesewas)} · {original.reason}
          </p>
          <p className="text-muted-foreground">
            {voiding
              ? "This removes the amount from the total and keeps the original in history."
              : "The replacement keeps the same staff member and date. The original stays in history."}
            {original.minutesLate !== null ? " Attendance will stay unchanged." : null}
          </p>
        </div>
        <DeductionForm
          key={editId + (voiding ? "void" : "correct")}
          action={
            voiding
              ? { kind: "void", originalId: editId }
              : { kind: "correct", originalId: editId, id: randomUUID() }
          }
          back={back}
          original={{
            label,
            date,
            amount: (original.amountPesewas / 100).toFixed(2),
            reason: original.reason,
          }}
        />
      </div>
    );
  }
  const { owner, workers, rows, page, hasNext, invalidDates, total } =
    await listDeductions(filters);
  if (!owner) delete filters.worker;
  const pageUrl = (number: number) =>
    "/deductions?" + new URLSearchParams({ ...filters, page: String(number) });
  return (
    <div className="space-y-6">
      <PageHeader
        title={owner ? "Deductions" : "My deductions"}
        actions={
          owner ? (
            <Button asChild className="min-h-11">
              <Link
                href={
                  "/deductions?new=1" +
                  (filters.worker ? "&worker=" + encodeURIComponent(filters.worker) : "")
                }
              >
                Add deduction
              </Link>
            </Button>
          ) : null
        }
      />
      {owner && (params.saved === "1" || params.saved === "correct" || params.saved === "void") ? (
        <p role="status" className="text-status-success-fg text-sm">
          {params.saved === "void"
            ? "Deduction voided."
            : params.saved === "correct"
              ? "Deduction corrected."
              : "Deduction recorded."}
        </p>
      ) : null}
      <Form
        action="/deductions"
        scroll={false}
        key={pageUrl(1)}
        className="flex flex-wrap items-end gap-4"
      >
        {owner ? (
          <div className="grid w-full min-w-0 gap-2 sm:max-w-xs">
            <Label htmlFor="worker">Staff member</Label>
            <Select name="worker" defaultValue={filters.worker ?? "all"}>
              <SelectTrigger id="worker" className="min-h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All staff</SelectItem>
                {workers.map((worker) => (
                  <SelectItem key={worker.id} value={worker.id}>
                    {workerLabel(worker)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {(["from", "to"] as const).map((key) => (
          <div className="grid min-w-0 gap-2" key={key}>
            <Label htmlFor={key}>{key === "from" ? "From" : "To"}</Label>
            <Input
              className="min-h-11"
              type="date"
              name={key}
              id={key}
              defaultValue={filters[key]}
            />
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="outline" className="min-h-11">
            Apply filters
          </Button>
          <Button asChild variant="ghost" className="min-h-11">
            <Link href="/deductions">Reset</Link>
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
            ? "No deductions match these filters."
            : "No deductions recorded yet."}
        </p>
      ) : (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tabular-nums">
            Total deductions · {formatPesewas(total)}
          </h2>
          <ul className="bg-card border-border divide-border divide-y rounded-lg border">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm"
              >
                <div className="min-w-0 flex-1 basis-56 space-y-2 wrap-anywhere">
                  {owner ? <p className="font-semibold">{workerLabel(row.worker)}</p> : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      {row.replacesId
                        ? "Replacement"
                        : row.minutesLate === null
                          ? "Manual"
                          : "Automatic"}
                    </Badge>
                    {row.voidedAt ? (
                      <Badge variant="outline">
                        {row.replacementAmount !== null ? "Corrected" : "Voided"}
                      </Badge>
                    ) : null}
                    <span className="text-muted-foreground">{reportDate(row.effectiveDate)}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{row.reason}</p>
                  {row.voidedAt ? (
                    <div className="text-muted-foreground space-y-1">
                      <p>
                        {row.replacementAmount !== null
                          ? "Replaced with " + money(row.replacementAmount)
                          : "Voided"}{" "}
                        by Super Admin · {changeTime.format(row.voidedAt)}
                      </p>
                      <p className="whitespace-pre-wrap">{row.voidReason}</p>
                    </div>
                  ) : null}
                  {row.minutesLate !== null && row.ratePesewas !== null ? (
                    <p className="text-muted-foreground tabular-nums">
                      {row.minutesLate} min × {money(row.ratePesewas)}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {row.voidedAt ? (
                    <del className="text-muted-foreground tabular-nums">
                      {money(row.amountPesewas)}
                    </del>
                  ) : (
                    <span className="text-negative font-semibold tabular-nums">
                      −{money(row.amountPesewas)}
                    </span>
                  )}
                  {owner && !row.voidedAt ? (
                    <>
                      <Button asChild variant="outline" className="min-h-11">
                        <Link
                          href={pageUrl(page) + "&correct=" + row.id}
                          aria-label={`Correct ${money(row.amountPesewas)} deduction for ${row.worker.name}`}
                        >
                          Correct
                        </Link>
                      </Button>
                      <Button asChild variant="outline" className="min-h-11">
                        <Link
                          href={pageUrl(page) + "&void=" + row.id}
                          aria-label={`Void ${money(row.amountPesewas)} deduction for ${row.worker.name}`}
                        >
                          Void
                        </Link>
                      </Button>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {page > 1 || hasNext ? (
        <nav aria-label="Deduction pages" className="flex flex-wrap items-center gap-3">
          {page > 1 ? (
            <Button variant="outline" asChild>
              <Link href={pageUrl(page - 1)}>Previous</Link>
            </Button>
          ) : null}
          <span className="text-sm">Page {page}</span>
          {hasNext ? (
            <Button variant="outline" asChild>
              <Link href={pageUrl(page + 1)}>Next</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

export default function DeductionsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground text-sm">
          Loading deductions…
        </p>
      }
    >
      <Deductions searchParams={searchParams} />
    </Suspense>
  );
}
