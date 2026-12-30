import Link from "next/link";
import { getEarningsPreview } from "@/server/services/payroll";
import { recordOpening } from "../payroll/actions";
import { EntryHistory } from "../payroll/entries";
import { OpeningBalanceForm } from "./payroll-form";
import { formatPesewas, reportDate } from "../dashboard/sales-report";
import { frequencies, openingKinds } from "./compensation";

type Preview = NonNullable<Awaited<ReturnType<typeof getEarningsPreview>>>;
type Periods = Preview["periods"];

function dateLabel(date: Date) {
  return reportDate(date.toISOString().slice(0, 10));
}

function EarningsRows({ periods }: { periods: Periods }) {
  return periods.map(
    ({
      component,
      frequency,
      start,
      last,
      payday,
      fullSalary,
      accrued,
      due,
      allocation,
      recovered,
      net,
    }) => (
      <div
        key={component + frequency + start.toISOString()}
        className="border-border space-y-3 border-t pt-4"
      >
        <div>
          <h3 className="font-medium">
            {frequencies[frequency]} {component.toLowerCase()}
          </h3>
          <p className="text-muted-foreground">
            {dateLabel(start)}
            {frequency !== "DAILY" ? " – " + dateLabel(last) : ""} · Payday {dateLabel(payday)}
          </p>
        </div>
        <dl className="grid gap-3 tabular-nums sm:grid-cols-3">
          {fullSalary !== null && (
            <div>
              <dt className="text-muted-foreground">Full salary</dt>
              <dd className="font-medium">{formatPesewas(fullSalary)}</dd>
            </div>
          )}
          <div>
            <dt className="text-muted-foreground">Earned so far</dt>
            <dd className="font-semibold">{formatPesewas(accrued)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Gross due</dt>
            <dd className="font-medium">{formatPesewas(due)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Estimated deductions</dt>
            <dd className="font-medium">{formatPesewas(recovered)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Estimated net</dt>
            <dd className="font-semibold">{formatPesewas(net)}</dd>
          </div>
        </dl>
        {allocation && (
          <details>
            <summary className="cursor-pointer py-2 font-medium">Salary by branch</summary>
            <dl className="space-y-1 tabular-nums">
              {allocation.branches.map(({ id, name, code, amount }) => (
                <div key={id} className="flex flex-wrap justify-between gap-x-3">
                  <dt className="wrap-anywhere">
                    {name} ({code})
                  </dt>
                  <dd>{formatPesewas(amount)}</dd>
                </div>
              ))}
              {allocation.unallocated > BigInt(0) && (
                <div className="flex flex-wrap justify-between gap-x-3">
                  <dt>Unallocated</dt>
                  <dd>{formatPesewas(allocation.unallocated)}</dd>
                </div>
              )}
            </dl>
          </details>
        )}
      </div>
    ),
  );
}

export function EarningsSummary({
  periods,
  preview,
  workerId,
}: {
  periods: Periods;
  preview?: Preview;
  workerId?: string;
}) {
  if (!periods.length && !preview) return null;
  const previous = periods.filter((p) => p.previous);
  return (
    <section className="bg-card border-border space-y-4 rounded-lg border p-5 text-sm sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">Earnings preview</h2>
        <p className="text-muted-foreground">
          Estimates use earnings so far across all branches. Deductions share one limit per payday.
          Gross due covers earnings that have reached payday.
        </p>
      </div>
      {preview && (
        <div className="bg-muted space-y-3 rounded-md p-4">
          <h3 className="font-medium">Since {reportDate(preview.start)} · Before payments</h3>
          <dl className="grid gap-3 tabular-nums sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Estimated net earnings</dt>
              <dd className="text-lg font-semibold">{formatPesewas(preview.net)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Estimated deductions</dt>
              <dd className="font-medium">{formatPesewas(preview.estimatedRecovery)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Debt carried forward</dt>
              <dd className="font-medium">{formatPesewas(preview.outstanding)}</dd>
            </div>
            {preview.applied > BigInt(0) && (
              <div>
                <dt className="text-muted-foreground">Already recovered</dt>
                <dd className="font-medium">{formatPesewas(preview.applied)}</dd>
              </div>
            )}
            {preview.credit > BigInt(0) && (
              <div>
                <dt className="text-muted-foreground">Deduction credit</dt>
                <dd className="font-medium">{formatPesewas(preview.credit)}</dd>
              </div>
            )}
          </dl>
          {preview.bonuses.length > 0 && (
            <details className="border-border border-t pt-2">
              <summary className="cursor-pointer py-2 font-medium">
                Bonuses · {formatPesewas(preview.bonusTotal)}
              </summary>
              <EntryHistory bonuses={preview.bonuses} advances={[]} />
            </details>
          )}
          {preview.advances.length > 0 && (
            <details className="border-border border-t pt-2">
              <summary className="cursor-pointer py-2 font-medium">
                Advances and repayments ({preview.advances.length})
              </summary>
              <p className="text-muted-foreground">
                Outstanding principal reflects approved repayments only.
              </p>
              <EntryHistory bonuses={[]} advances={preview.advances} />
            </details>
          )}
          {preview.balances.length > 0 && (
            <details>
              <summary className="cursor-pointer py-2 font-medium">
                Opening balances included
              </summary>
              <dl className="space-y-2 tabular-nums">
                {preview.balances.map((balance) => (
                  <div className="flex flex-wrap justify-between gap-x-3" key={balance.id}>
                    <dt>
                      {openingKinds[balance.kind]} through {reportDate(balance.through)}
                    </dt>
                    <dd>{formatPesewas(BigInt(balance.amount))}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      )}
      <EarningsRows periods={periods.filter((p) => !p.previous)} />
      {previous.length > 0 && (
        <details className="border-border space-y-4 border-t pt-2">
          <summary className="cursor-pointer py-2 font-medium">Previous pay periods</summary>
          <EarningsRows periods={previous} />
        </details>
      )}
      {workerId && preview && (
        <OpeningBalanceForm
          key={preview.balances.map((b) => b.id).join(",")}
          saved={preview.balances.map((b) => b.kind)}
          firstAgreement={preview.start}
          version={preview.version}
          today={preview.today}
          saveAction={recordOpening.bind(null, workerId)}
        />
      )}
    </section>
  );
}

export async function PeriodEarnings({ workerId }: { workerId?: string }) {
  const preview = await getEarningsPreview(workerId);
  if (!preview) return null;
  if (workerId)
    return <EarningsSummary periods={preview.periods} preview={preview} workerId={workerId} />;
  return <MonthlyEarnings month={preview.month} />;
}

export function MonthlyEarnings({ month }: { month: Preview["month"] }) {
  return (
    <section className="bg-card border-border space-y-4 rounded-lg border p-5 text-sm sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">My earnings this month</h2>
        <span className="text-muted-foreground">
          {month.monthEndPay ? "Payday" : "Month ends"} · {reportDate(month.payday)}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-4 tabular-nums sm:grid-cols-3">
        {Object.entries({
          "Today’s commission": month.dailyCommission,
          "This week’s commission": month.weeklyCommission,
          "Gross this month": month.gross,
          Deductions: month.deductions,
          "Advance repayments": month.repayments,
          "Expected net pay": month.net,
        }).map(([label, amount]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-semibold wrap-anywhere">{formatPesewas(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground">
        Commission covers sales across all branches. The week starts on Monday. Gross and net
        estimates cover this month’s paydays before payments.
      </p>
      <Link
        href="/earnings"
        className="text-primary inline-flex min-h-11 items-center text-sm font-medium hover:underline"
      >
        View My Earnings
      </Link>
    </section>
  );
}
