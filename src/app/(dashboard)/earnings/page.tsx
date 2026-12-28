import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getMyEarnings } from "@/server/services/payroll";
import { saleReference } from "@/server/services/pos";
import { reportRange, type ReportFilters } from "@/server/services/reports";
import { formatPesewas, PeriodFilter, reportDate } from "../dashboard/sales-report";
import { decimalText, payLabel } from "../workers/compensation";
import { EarningsSummary } from "../workers/period-earnings";
import { Payments } from "../payroll/payments";
import { MyPayslips, PayslipView } from "../payroll/payslip";

type Props = {
  searchParams: Promise<ReportFilters & { page?: string | string[]; slip?: string | string[] }>;
};

async function Earnings({ searchParams }: Props) {
  const [account, filters] = await Promise.all([requireActiveUser(), searchParams]);
  if (account.role === "SUPER_ADMIN") redirect("/payroll");
  if (typeof filters.slip === "string") return <PayslipView id={filters.slip} personal />;
  const range = reportRange(filters, new Date());
  const controls = <PeriodFilter path="/earnings" filters={filters} />;
  if (!range)
    return (
      <>
        {controls}
        <p role="alert" className="text-destructive text-sm">
          Choose a reporting period or enter valid start and end dates in order.
        </p>
      </>
    );
  const report = await getMyEarnings(
    range,
    typeof filters.page === "string" ? Number(filters.page) : 1,
  );
  if (!report)
    return (
      <p role="status" className="bg-card border-border rounded-lg border p-5 text-sm">
        Your compensation has not started yet. Ask the Super Admin to confirm your pay terms and
        start date.
      </p>
    );
  const { period } = range;
  const { terms, preview, page, hasNext, from, to } = report;
  function pageUrl(next: number) {
    const params = new URLSearchParams({ period, page: String(next) });
    if (period === "custom") {
      params.set("from", from);
      params.set("to", to);
    }
    return "/earnings?" + params;
  }
  return (
    <>
      <section className="space-y-1 text-sm">
        <h2 className="font-semibold">Current terms · From {reportDate(terms.effectiveDate)}</h2>
        <p>
          {payLabel(terms)} · Recovery limit {decimalText(terms.recoveryBps)}% per payday
        </p>
      </section>
      {controls}
      <section className="bg-card border-border space-y-4 rounded-lg border p-5 text-sm sm:p-6">
        <h2 className="text-lg font-semibold">
          {reportDate(report.from)}
          {report.from !== report.to && " – " + reportDate(report.to)} · All branches
        </h2>
        <dl className="grid gap-4 tabular-nums sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Gross earnings</dt>
            <dd className="text-lg font-semibold">{formatPesewas(report.gross)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Salary earned</dt>
            <dd className="font-medium">{formatPesewas(report.salary)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Commission earned</dt>
            <dd className="font-medium">{formatPesewas(report.commission)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Leave pay</dt>
            <dd className="font-medium">{formatPesewas(report.leavePay)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Bonuses</dt>
            <dd className="font-medium">{formatPesewas(report.bonus)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">New deductions</dt>
            <dd className="font-medium">{formatPesewas(report.deductions)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Estimated recovery</dt>
            <dd className="font-medium">{formatPesewas(report.estimatedRecovery)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Already recovered</dt>
            <dd className="font-medium">{formatPesewas(report.recovered)}</dd>
          </div>
        </dl>
        <p className="text-muted-foreground">
          Earnings and new deductions use the dates they arose. Recoveries use paydays in this
          period and can include older debt.
        </p>
        {report.branches.length > 0 && (
          <div className="border-border space-y-2 border-t pt-4">
            <h3 className="font-medium">Commission by branch</h3>
            <dl className="space-y-2 tabular-nums">
              {report.branches.map((branch) => (
                <div className="flex flex-wrap justify-between gap-x-3" key={branch.id}>
                  <dt className="wrap-anywhere">
                    {branch.name} ({branch.code}) · {branch.count}{" "}
                    {branch.count === 1 ? "sale" : "sales"}
                  </dt>
                  <dd>{formatPesewas(branch.commission)}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Commissions and deductions</h2>
        {report.activity.length ? (
          <ul className="bg-card border-border divide-border divide-y rounded-lg border px-4 text-sm">
            {report.activity.map((row) => (
              <li
                key={row.kind + row.id}
                className="flex flex-wrap items-start justify-between gap-2 py-4"
              >
                <div className="min-w-0 space-y-1 wrap-anywhere">
                  <p className="font-medium">
                    {row.kind === "sale"
                      ? saleReference(row.reference) + " · " + row.branch
                      : row.late
                        ? "Late arrival"
                        : "Manual deduction"}
                  </p>
                  <p className="text-muted-foreground">
                    {reportDate(row.date)} ·{" "}
                    {row.kind === "sale"
                      ? decimalText(row.rate) + "% of " + formatPesewas(row.total)
                      : row.reason}
                  </p>
                  {row.kind === "deduction" && (
                    <p className="text-muted-foreground">
                      Recovered {formatPesewas(row.applied)} · Estimated recovery{" "}
                      {formatPesewas(row.estimated)}
                    </p>
                  )}
                </div>
                <span className="font-medium tabular-nums">
                  {formatPesewas(row.kind === "sale" ? row.amount : -row.amount)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            No commissions or deductions for these dates.
          </p>
        )}
        {page > 1 || hasNext ? (
          <nav aria-label="Earnings pages" className="flex items-center gap-4 text-sm">
            {page > 1 && (
              <Button variant="outline" asChild>
                <Link href={pageUrl(page - 1)}>Previous</Link>
              </Button>
            )}
            Page {page}
            {hasNext && (
              <Button variant="outline" asChild>
                <Link href={pageUrl(page + 1)}>Next</Link>
              </Button>
            )}
          </nav>
        ) : null}
      </section>
      <EarningsSummary periods={preview.periods} preview={preview} />
      <Suspense fallback={<p role="status">Loading payslips…</p>}>
        <MyPayslips />
      </Suspense>
      <Suspense fallback={<p role="status">Loading payments…</p>}>
        <Payments personal />
      </Suspense>
    </>
  );
}

export default function EarningsPage({ searchParams }: Props) {
  return (
    <div className="space-y-6">
      <PageHeader title="My Earnings" />
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground text-sm">
            Loading earnings…
          </p>
        }
      >
        <Earnings searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
