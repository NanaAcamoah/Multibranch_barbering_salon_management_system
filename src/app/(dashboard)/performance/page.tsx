import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { getMyPerformance, type ReportFilters } from "@/server/services/reports";
import {
  PeriodFilter,
  reportDate,
  SalesTable,
  SalesTotals,
  formatPesewas,
} from "../dashboard/sales-report";

type Props = { searchParams: Promise<ReportFilters> };

async function Performance({ searchParams }: Props) {
  const filters = await searchParams;
  const report = await getMyPerformance(filters);
  const controls = <PeriodFilter path="/performance" filters={filters} />;
  if ("error" in report)
    return (
      <>
        {controls}
        <p role="alert" className="text-destructive text-sm">
          {report.error}
        </p>
      </>
    );
  const { range, totals, attendanceSummary, locations, popular, daily, weekly, commissions } =
    report;
  const hasCommission = commissions.byBranch.size > 0;
  return (
    <>
      {controls}
      <SalesTotals
        range={range}
        totals={totals}
        personal
        branch="All branches"
        grossCommission={hasCommission ? commissions.totalPesewas : undefined}
      />
      <section className="space-y-3" aria-labelledby="attendance-summary">
        <h2 id="attendance-summary" className="text-lg font-semibold">
          Attendance
        </h2>
        <dl className="bg-card border-border grid grid-cols-2 gap-4 rounded-lg border p-4 sm:grid-cols-3 xl:grid-cols-5">
          {[
            ["Days present", attendanceSummary.present],
            ["Days late", attendanceSummary.late],
            ["Days on leave", attendanceSummary.leave],
            ["Off days", attendanceSummary.off],
            ["Lateness deductions", formatPesewas(attendanceSummary.latePesewas)],
          ].map(([label, value]) => (
            <div key={label} className="space-y-1">
              <dt className="text-muted-foreground text-sm">{label}</dt>
              <dd className="text-lg font-semibold wrap-anywhere tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground text-sm">
          Days present include late arrivals. Approved leave and off days count through today.
        </p>
      </section>
      <div className="grid min-w-0 gap-6 xl:grid-cols-[2fr_1fr]">
        <section className="min-w-0 space-y-3">
          <h2 className="text-lg font-semibold">Branches</h2>
          <SalesTable
            label="Branch"
            filters={filters}
            rows={locations}
            showAttendance
            commissions={hasCommission ? commissions.byBranch : undefined}
          />
        </section>
        <section className="min-w-0 space-y-3">
          <h2 className="text-lg font-semibold">Popular services</h2>
          {popular.length ? (
            <ol className="bg-card border-border divide-border divide-y rounded-lg border px-4 text-sm">
              {popular.map((item) => (
                <li key={item.id} className="flex justify-between gap-3 py-3">
                  <span className="wrap-anywhere">{item.name}</span>
                  <span className="font-semibold tabular-nums">{item.quantity}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground text-sm">No approved services for this period.</p>
          )}
        </section>
      </div>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Sales trends</h2>
        {daily.size ? (
          <>
            <p className="text-muted-foreground text-sm">
              Only dates with transactions appear. Weeks start on Monday and include only the
              selected dates.
            </p>
            <SalesTable
              label="Day"
              filters={filters}
              rows={Array.from(daily, ([id, row]) => ({ ...row, id, name: reportDate(id) }))}
            />
            <SalesTable
              label="Week of"
              filters={filters}
              rows={Array.from(weekly, ([id, row]) => ({ ...row, id, name: reportDate(id) }))}
            />
          </>
        ) : (
          <p className="text-muted-foreground text-sm">No transactions for this period.</p>
        )}
      </section>
    </>
  );
}

export default function PerformancePage({ searchParams }: Props) {
  return (
    <div className="space-y-6">
      <PageHeader title="My performance" />
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground text-sm">
            Loading performance…
          </p>
        }
      >
        <Performance searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
