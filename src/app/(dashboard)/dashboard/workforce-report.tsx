import { ArrowUpRight, Building2, UserCheck, Users, UserX } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getWorkforceSummary, type ReportFilters } from "@/server/services/reports";
import { dashboardPayroll, Selector } from "../payroll/periods";
import { workerRoleLabels } from "../workers/worker-roles";
import { formatPesewas, interval, PeriodFilter } from "./sales-report";

type Report = Extract<Awaited<ReturnType<typeof getWorkforceSummary>>, { totals: unknown }>;
const number = new Intl.NumberFormat("en-GH");

function ReviewLink({ href, label, count }: { href: string; label: string; count: number }) {
  return (
    <li>
      <Link
        href={href}
        prefetch={false}
        className="hover:text-primary focus-visible:ring-ring flex min-h-11 items-center justify-between gap-3 rounded-md py-2 text-sm focus-visible:ring-2"
      >
        {label}
        <span className="flex items-center gap-2">
          <span
            className={
              count
                ? "bg-accent text-accent-foreground rounded-full px-2 py-0.5 font-semibold tabular-nums"
                : "text-muted-foreground tabular-nums"
            }
          >
            {number.format(count)}
          </span>
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </span>
      </Link>
    </li>
  );
}

async function PayrollReviews() {
  const { rows, disputedPayments } = await dashboardPayroll();
  return (
    <>
      <ReviewLink
        href="/payroll?view=periods&status=Pending+approval"
        label="Pending payroll approvals"
        count={rows.filter((r) => r.status === "Pending approval").length}
      />
      <ReviewLink
        href="/payroll?view=payments&status=Disputed"
        label="Payment disputes"
        count={disputedPayments}
      />
    </>
  );
}

export async function WorkforceOverview() {
  const result = await getWorkforceSummary();
  if ("error" in result) return <p role="alert">{result.error}</p>;
  const { overview, totals, branch, range } = result;
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">
        Business overview{" "}
        <span className="text-muted-foreground text-sm font-normal">· All branches</span>
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total branches"
          value={number.format(overview.branches)}
          icon={<Building2 className="size-5" />}
        />
        <StatCard
          label="Total staff"
          value={number.format(overview.total)}
          icon={<Users className="size-5" />}
        />
        <StatCard
          label="Active staff"
          value={number.format(overview.active)}
          icon={<UserCheck className="size-5" />}
        />
        <StatCard
          label="Inactive staff"
          value={number.format(overview.inactive)}
          icon={<UserX className="size-5" />}
        />
      </div>
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Card className="min-w-0 wrap-anywhere">
          <CardHeader>
            <CardTitle>Today’s attendance</CardTitle>
            <CardDescription>
              {branch} · {interval(range)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {Object.entries({
                Present: totals.present,
                "Late arrivals": totals.late,
                "Yet to clock in": totals.waiting,
                "On leave": totals.leave,
                "Off day": totals.off,
                "Pending review": totals.pending,
              }).map(([label, value]) => (
                <div className="space-y-1" key={label}>
                  <dt className="text-muted-foreground text-sm">{label}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{number.format(value)}</dd>
                </div>
              ))}
            </dl>
            <Button variant="outline" asChild className="min-h-11 sm:min-h-9">
              <Link href="/attendance">View attendance</Link>
            </Button>
          </CardContent>
        </Card>
        <Card className="min-w-0 wrap-anywhere">
          <CardHeader>
            <CardTitle>Requires your attention</CardTitle>
            <CardDescription>All branches</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-border divide-y">
              <ReviewLink
                href="/attendance#attendance-requests"
                label={result.selectedBranch ? "Missed check-ins · " + branch : "Missed check-ins"}
                count={overview.corrections}
              />
              <ReviewLink
                href="/attendance?view=pending"
                label="Leave and off-day requests"
                count={overview.timeOff}
              />
              <ReviewLink
                href="/workers?status=pending"
                label="Pending staff activations"
                count={overview.activations}
              />
              <Suspense
                fallback={
                  <li className="text-muted-foreground py-3 text-sm" role="status">
                    Loading payroll reviews…
                  </li>
                }
              >
                <PayrollReviews />
              </Suspense>
            </ul>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

function WorkforceFilters({ filters, report }: { filters: ReportFilters; report: Report }) {
  const { range, workers } = report;
  const field = (key: "role" | "worker" | "sort") =>
    typeof filters[key] === "string" ? filters[key] : "";
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Reporting period</h2>
      <PeriodFilter path="/dashboard" filters={filters} owner />
      <Form
        action="/dashboard"
        scroll={false}
        className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <input type="hidden" name="view" value="workforce" />
        <input type="hidden" name="period" value={range.period} />
        {range.period === "custom" && (
          <>
            <input type="hidden" name="from" value={range.from} />
            <input type="hidden" name="to" value={range.to} />
          </>
        )}
        <Selector name="role" label="Role" value={field("role")} options={workerRoleLabels} />
        <Selector
          name="worker"
          label="Staff"
          value={field("worker")}
          options={Object.fromEntries(workers.map((w) => [w.id, w.label]))}
        />
        <Selector
          name="sort"
          label="Sort by"
          value={field("sort")}
          options={{
            present: "Most days present",
            late: "Most late arrivals",
            services: "Most services",
            revenue: "Highest revenue",
          }}
          allLabel="Staff name"
        />
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" type="submit">
            Apply filters
          </Button>
          <Button className="min-h-11" asChild variant="outline">
            <Link href="/dashboard?view=workforce" scroll={false}>
              Reset
            </Link>
          </Button>
        </div>
      </Form>
      <p className="text-muted-foreground text-sm">
        {report.branch} · {interval(range)} · {number.format(report.total)} staff
      </p>
    </section>
  );
}

function ColumnHeadings({ labels }: { labels: string[] }) {
  return (
    <TableHeader>
      <TableRow>
        {labels.map((label, index) => (
          <TableHead scope="col" key={label} className={index ? "text-right" : undefined}>
            {label}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

function StaffName({ row }: { row: Report["rows"][number] }) {
  return (
    <TableHead scope="row" className="min-w-48 wrap-anywhere whitespace-normal">
      {row.name}
      <span className="text-muted-foreground block text-xs font-normal">
        {workerRoleLabels[row.role]} · {row.staffId}
      </span>
    </TableHead>
  );
}

function StaffTables({ report }: { report: Report }) {
  const { rows, totals } = report;
  return (
    <>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Staff attendance</h2>
        <p className="text-muted-foreground text-sm">
          Late arrivals count as present. No check-in counts past assigned days without an arrival,
          pending check-in, approved leave or off day at any branch.
        </p>
        <div className="bg-card border-border rounded-lg border">
          <Table
            aria-label="Staff attendance in days"
            className="tabular-nums [&_td]:text-right [&_tr>*]:px-3"
          >
            <ColumnHeadings
              labels={["Staff", "Present", "Late", "Pending", "Leave", "Off", "No check-in"]}
            />
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <StaffName row={row} />
                  <TableCell>{row.present}</TableCell>
                  <TableCell>{row.late}</TableCell>
                  <TableCell>{row.pending}</TableCell>
                  <TableCell>{row.leave}</TableCell>
                  <TableCell>{row.off}</TableCell>
                  <TableCell>{row.missing}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted font-semibold">
                <TableHead scope="row">All matching staff</TableHead>
                <TableCell>{number.format(totals.present)}</TableCell>
                <TableCell>{number.format(totals.late)}</TableCell>
                <TableCell>{number.format(totals.pending)}</TableCell>
                <TableCell>{number.format(totals.leave)}</TableCell>
                <TableCell>{number.format(totals.off)}</TableCell>
                <TableCell>{number.format(totals.missing)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Service performance</h2>
        <p className="text-muted-foreground text-sm">
          Approved sales at the service branch. Commission uses the rate in effect on each sale.
        </p>
        <div className="bg-card border-border rounded-lg border">
          <Table
            aria-label="Service performance"
            className="tabular-nums [&_td]:text-right [&_tr>*]:px-3"
          >
            <ColumnHeadings labels={["Staff", "Services", "Revenue", "Commission"]} />
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <StaffName row={row} />
                  <TableCell>{number.format(row.services)}</TableCell>
                  <TableCell>{formatPesewas(row.revenue)}</TableCell>
                  <TableCell>{formatPesewas(row.commission)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted font-semibold">
                <TableHead scope="row">All matching staff</TableHead>
                <TableCell>{number.format(totals.services)}</TableCell>
                <TableCell>{formatPesewas(totals.revenue)}</TableCell>
                <TableCell>{formatPesewas(totals.commission)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </section>
    </>
  );
}

export async function WorkforceReport({ filters }: { filters: ReportFilters }) {
  const report = await getWorkforceSummary(filters);
  if ("error" in report)
    return (
      <section className="space-y-3">
        <PeriodFilter path="/dashboard" filters={filters} owner />
        <p role="alert" className="text-destructive text-sm">
          {report.error}
        </p>
      </section>
    );
  const { distribution, page, pages } = report;
  function href(n: number) {
    const params = new URLSearchParams({ view: "workforce", page: String(n) });
    for (const key of ["role", "worker", "sort", "period", "from", "to"] as const) {
      const value = filters[key];
      if (typeof value === "string") params.set(key, value);
    }
    return "/dashboard?" + params + "#workforce-staff";
  }
  return (
    <>
      <WorkforceFilters filters={filters} report={report} />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Staff distribution</h2>
        <p className="text-muted-foreground text-sm">
          Current active staff by primary role. Staff assigned to several branches appear once at
          each branch.
        </p>
        {distribution.length ? (
          <div className="bg-card border-border rounded-lg border">
            <Table
              aria-label="Current staff distribution"
              className="tabular-nums [&_td]:text-right [&_tr>*]:px-3"
            >
              <ColumnHeadings labels={["Branch", "Managers", "Barbers", "Cashiers", "Total"]} />
              <TableBody>
                {distribution.map((b) => (
                  <TableRow key={b.code}>
                    <TableHead scope="row" className="min-w-32 wrap-anywhere whitespace-normal">
                      {b.name} · {b.code}
                    </TableHead>
                    <TableCell>{b.MANAGER}</TableCell>
                    <TableCell>{b.BARBER}</TableCell>
                    <TableCell>{b.CASHIER}</TableCell>
                    <TableCell className="font-semibold">{b.total}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p>No branches yet.</p>
        )}
      </section>
      <div className="scroll-mt-32 space-y-8" id="workforce-staff">
        {report.rows.length ? (
          <StaffTables report={report} />
        ) : (
          <p role="status">
            {report.workers.length
              ? "No staff match this branch, period and filters."
              : "No staff enrolled yet."}
          </p>
        )}
        {pages > 1 && (
          <nav
            className="flex flex-wrap items-center gap-3 text-sm"
            aria-label="Staff report pages"
          >
            {page > 1 && (
              <Button variant="outline" asChild>
                <Link href={href(page - 1)}>Previous</Link>
              </Button>
            )}
            Page {page} of {pages}
            {page < pages && (
              <Button variant="outline" asChild>
                <Link href={href(page + 1)}>Next</Link>
              </Button>
            )}
          </nav>
        )}
      </div>
    </>
  );
}
