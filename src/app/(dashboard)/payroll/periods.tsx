import Form from "next/form";
import Link from "next/link";
import { cache } from "react";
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
import type { PayrollStatement } from "@/db/schema";
import { getPayrollOverview } from "@/server/services/payroll";
import { formatPesewas, reportDate } from "../dashboard/sales-report";
import { decimalText, validDay } from "../workers/compensation";
import { confirmPayday } from "./actions";
import { ApprovalButton } from "./approval-button";

type Overview = Awaited<ReturnType<typeof getPayrollOverview>>;
type Row = Overview["rows"][number];
export type PayrollFilters = Record<string, string | string[] | undefined>;

export function Selector({
  name,
  label,
  value,
  options,
  allLabel = "All",
}: {
  name: string;
  label: string;
  value: string;
  options: Record<string, string>;
  allLabel?: string;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Select key={value} name={name} defaultValue={value || "all"}>
        <SelectTrigger id={name} className="min-h-11 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{allLabel}</SelectItem>
          {Object.entries(options).map(([id, text]) => (
            <SelectItem key={id} value={id}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function PayrollTotals({ rows }: { rows: Row[] }) {
  let gross = BigInt(0),
    bonuses = BigInt(0),
    leavePay = BigInt(0),
    recovered = BigInt(0),
    approved = BigInt(0),
    paid = BigInt(0),
    outstanding = BigInt(0),
    disputes = 0,
    pending = 0,
    overdue = 0;
  for (const row of rows) {
    gross += row.gross;
    for (const item of row.statement.earnings) {
      if (item.component === "Bonus") bonuses += BigInt(item.gross);
      if (item.component === "Leave pay") leavePay += BigInt(item.gross);
    }
    recovered += row.recovered;
    if (row.approved) approved += row.net;
    paid += row.paid;
    if (row.approved) outstanding += row.outstanding;
    if (row.disputed) disputes++;
    if (row.status === "Pending approval") pending++;
    if (row.overdue) overdue++;
  }
  return (
    <dl className="grid grid-cols-2 gap-4 text-sm lg:grid-cols-5">
      {Object.entries({
        "Gross earnings": formatPesewas(gross),
        Bonuses: formatPesewas(bonuses),
        "Leave pay": formatPesewas(leavePay),
        Deductions: formatPesewas(recovered),
        "Net earnings": formatPesewas(gross - recovered),
        "Approved net": formatPesewas(approved),
        Paid: formatPesewas(paid),
        "Approved outstanding": formatPesewas(outstanding),
        "Disputed periods": disputes,
        "Pending approval": pending + " · " + overdue + " overdue",
      }).map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="mt-1 font-semibold wrap-anywhere tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const dashboardPayroll = cache(() => getPayrollOverview());

export async function DashboardPayroll() {
  const { rows, advanceRecovered, advanceOutstanding } = await dashboardPayroll();
  if (!rows.length && !advanceOutstanding && !advanceRecovered) return null;
  return (
    <section className="bg-card border-border space-y-4 rounded-lg border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Payroll · All branches</h2>
        <Link
          href="/payroll?view=periods"
          className="text-sm font-medium underline underline-offset-4"
        >
          Review payroll periods
        </Link>
      </div>
      <PayrollTotals rows={rows} />
      <Link
        href="/payroll?view=advances"
        className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-2 text-sm tabular-nums hover:underline"
      >
        <span>Advances repaid {formatPesewas(advanceRecovered)}</span>
        <span>Outstanding advances {formatPesewas(advanceOutstanding)}</span>
      </Link>
    </section>
  );
}

function Items({ statement }: { statement: PayrollStatement }) {
  return (
    <div className="space-y-3">
      {statement.earnings.map((e) => (
        <details key={e.key}>
          <summary className="cursor-pointer py-1">
            {e.opening ? "Opening balance · " : ""}
            {e.component} · {reportDate(e.start)}
            {e.start !== e.last ? " – " + reportDate(e.last) : ""} ·{" "}
            {formatPesewas(BigInt(e.gross))}
          </summary>
          <ul className="text-muted-foreground max-h-56 space-y-1 overflow-y-auto py-2">
            {e.sources.map((s) => (
              <li key={s.id}>
                {reportDate(s.date)} · {s.label} · {formatPesewas(BigInt(s.amount))}
              </li>
            ))}
          </ul>
        </details>
      ))}
      {statement.adjustments?.map((a) => (
        <p key={a.approvalId}>
          Adjustment from {reportDate(a.payday)} · {formatPesewas(BigInt(a.amount))}
        </p>
      ))}
      <p className="text-muted-foreground">
        Recovery limit {decimalText(statement.recoveryBps)}% for this payday
      </p>
      {statement.recoveries.map((r) => (
        <p key={r.key + r.sourceId}>
          {reportDate(r.date)} · {r.reason} · −{formatPesewas(BigInt(r.amount))}
        </p>
      ))}
    </div>
  );
}

function Payday({ row }: { row: Row }) {
  const { worker, payday, statement, revisions, net, early, approved, blockedBy } = row;
  const previous = revisions[0];
  const date = reportDate(payday);
  const prior = previous ? previous.gross - previous.recovered : BigInt(0);
  const label = previous
    ? "Review revised total"
    : early
      ? "Approve accrued earnings"
      : "Approve payroll";
  const description =
    worker.name +
    " (" +
    worker.staffId +
    ") · " +
    date +
    ". Gross " +
    formatPesewas(row.gross) +
    ", deductions " +
    formatPesewas(row.recovered) +
    ", net " +
    formatPesewas(net) +
    "." +
    (previous ? " This replaces the previous total of " + formatPesewas(prior) + "." : "");
  return (
    <article className="bg-card border-border space-y-3 rounded-lg border p-4 text-sm wrap-anywhere sm:p-5">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h3 className="font-semibold">
            <Link className="hover:underline" href={"/workers/" + worker.id}>
              {worker.name}
            </Link>{" "}
            · {worker.staffId}
            {worker.inactive ? " · Inactive" : ""}
          </h3>
          <p className="text-muted-foreground">
            Payday {date} · {row.status}
            {row.overdue ? " · Overdue" : ""}
            {row.disputed ? " · Disputed" : ""}
          </p>
        </div>
        <p className="font-semibold tabular-nums">Net {formatPesewas(net)}</p>
      </div>
      <p>
        Gross {formatPesewas(row.gross)} · Deductions {formatPesewas(row.recovered)}
      </p>
      <p>
        Paid {formatPesewas(row.paid)} · Outstanding {formatPesewas(row.outstanding)}
      </p>
      {row.carried > BigInt(0) && (
        <p className="text-muted-foreground">
          Overpayment carried forward {formatPesewas(row.carried)}
        </p>
      )}
      {previous && (
        <Link
          className="mr-4 inline-block py-2 font-medium underline"
          href={"/payroll?slip=" + previous.id}
        >
          View approved payslip
        </Link>
      )}
      {(row.paid > BigInt(0) || approved) && (
        <Link
          className="inline-block py-2 font-medium underline"
          href={"/payroll?view=payments&worker=" + worker.id}
        >
          View payments
        </Link>
      )}
      {previous && !approved && (
        <p className="bg-status-warning-bg text-status-warning-fg rounded-md p-3">
          Previously approved {formatPesewas(prior)}. Change {formatPesewas(net - prior)}. Review
          the new total before payment.
        </p>
      )}
      <details className="border-border border-t pt-1">
        <summary className="cursor-pointer py-3 font-medium">
          {approved ? "View statement" : "Review earnings and deductions"}
        </summary>
        <Items statement={statement} />
        {revisions.map((r) => (
          <details key={r.id} className="mt-3">
            <summary className="cursor-pointer py-2">
              {r.early ? "Early approval" : "Approval"} {r.revision} ·{" "}
              {reportDate(r.approvedAt.toISOString().slice(0, 10))} · Net{" "}
              {formatPesewas(r.gross - r.recovered)}
            </summary>
            <Items statement={r.statement} />
            <Link
              className="inline-block py-2 font-medium underline"
              href={"/payroll?slip=" + r.id}
            >
              View payslip for approval {r.revision}
            </Link>
          </details>
        ))}
        {!approved && (
          <div className="pt-4">
            {blockedBy ? (
              <Link
                className="underline"
                href={
                  "/payroll?view=periods&worker=" +
                  worker.id +
                  "&from=" +
                  blockedBy +
                  "&to=" +
                  blockedBy
                }
              >
                Review deductions for {reportDate(blockedBy)} first
              </Link>
            ) : (
              <ApprovalButton
                key={row.version}
                label={label}
                description={description}
                saveAction={confirmPayday.bind(null, worker.id, payday, row.version)}
              />
            )}
          </div>
        )}
      </details>
    </article>
  );
}

export async function PayrollPeriods({ filters }: { filters: PayrollFilters }) {
  const { staff, rows, locations } = await getPayrollOverview();
  const value = (name: string) =>
    typeof filters[name] === "string" && filters[name] !== "all" ? filters[name] : "";
  const worker = value("worker"),
    branch = value("branch"),
    from = value("from"),
    to = value("to"),
    type = value("type"),
    status = value("status");
  const invalid = (from && !validDay(from)) || (to && !validDay(to)) || (from && to && from > to);
  const matches = rows.filter(
    (r) =>
      (!worker || r.worker.id === worker) &&
      (!branch || r.branchIds.has(branch)) &&
      (!from || r.payday >= from) &&
      (!to || r.payday <= to) &&
      (!type || r.agreement === type) &&
      (!status ||
        r.status === status ||
        (status === "Overdue" && r.overdue) ||
        (status === "Disputed" && r.disputed)),
  );
  const page = Math.min(
    Math.ceil(matches.length / 20) || 1,
    Math.max(1, Math.floor(Number(value("page"))) || 1),
  );
  function url(n: number) {
    return (
      "/payroll?" +
      new URLSearchParams({
        view: "periods",
        worker,
        branch,
        from,
        to,
        type,
        status,
        page: String(n),
      })
    );
  }
  return (
    <section className="space-y-5">
      <h2 className="text-lg font-semibold">Payroll periods</h2>
      <Form action="/payroll" scroll={false} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <input type="hidden" name="view" value="periods" />
        <Selector
          name="worker"
          label="Staff"
          value={worker}
          options={Object.fromEntries(staff.map((w) => [w.id, w.name + " · " + w.staffId]))}
        />
        <Selector
          name="branch"
          label="Branch"
          value={branch}
          options={Object.fromEntries(locations.map((b) => [b.id, b.name]))}
        />
        <Selector
          name="type"
          label="Agreement"
          value={type}
          options={{
            salary: "Fixed salary",
            commission: "Commission only",
            hybrid: "Salary + commission",
          }}
        />
        <Selector
          name="status"
          label="Status"
          value={status}
          options={Object.fromEntries(
            [
              "In progress",
              "Pending approval",
              "Approved",
              "Partially paid",
              "Paid",
              "Overdue",
              "Disputed",
            ].map((s) => [s, s]),
          )}
        />
        {["from", "to"].map((name) => (
          <div key={name + value(name)} className="grid min-w-0 gap-2">
            <Label htmlFor={name}>Payday {name}</Label>
            <Input
              id={name}
              name={name}
              type="date"
              defaultValue={value(name)}
              className="min-h-11"
            />
          </div>
        ))}
        <div className="flex items-center gap-3">
          <Button type="submit" className="min-h-11">
            Apply filters
          </Button>
          <Button variant="outline" asChild className="min-h-11">
            <Link href="/payroll?view=periods">Reset</Link>
          </Button>
        </div>
      </Form>
      {invalid ? (
        <p role="alert" className="text-destructive text-sm">
          Choose valid paydays in date order.
        </p>
      ) : !matches.length ? (
        <p role="status">No matching payroll periods.</p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            Totals include earnings to date and estimated deductions. Each approval covers the
            worker’s full payday across all branches.
          </p>
          <PayrollTotals rows={matches} />
          {matches.slice((page - 1) * 20, page * 20).map((row) => (
            <Payday key={row.worker.id + row.payday} row={row} />
          ))}
          {matches.length > 20 && (
            <nav aria-label="Payroll pages" className="flex items-center gap-3">
              {page > 1 && (
                <Button variant="outline" asChild>
                  <Link href={url(page - 1)}>Previous</Link>
                </Button>
              )}
              Page {page} of {Math.ceil(matches.length / 20)}
              {page * 20 < matches.length && (
                <Button variant="outline" asChild>
                  <Link href={url(page + 1)}>Next</Link>
                </Button>
              )}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
