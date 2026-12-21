import {
  Banknote,
  CircleOff,
  Percent,
  ReceiptText,
  Scale,
  Scissors,
  Users,
  Wallet,
} from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getSalesSummary, periods, type ReportFilters } from "@/server/services/reports";

type Summary = Extract<Awaited<ReturnType<typeof getSalesSummary>>, { totals: unknown }>;
type Totals = Summary["totals"];
const currency = new Intl.NumberFormat("en-GH", {
  style: "currency",
  currency: "GHS",
  currencyDisplay: "code",
});
function decimal(amount: bigint) {
  // Pass decimal text to Intl so even consolidated totals retain the last pesewa.
  const negative = amount < BigInt(0);
  const digits = String(negative ? -amount : amount).padStart(3, "0");
  return ((negative ? "-" : "") + digits.slice(0, -2) + "." + digits.slice(-2)) as `${number}`;
}
export function formatPesewas(amount: bigint) {
  return currency.format(decimal(amount));
}
const percentage = new Intl.NumberFormat("en-GH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const date = new Intl.DateTimeFormat("en-GH", {
  timeZone: "Africa/Accra",
  day: "numeric",
  month: "short",
  year: "numeric",
});
export function reportDate(value: string) {
  return date.format(new Date(value + "T00:00:00Z"));
}
export function worked(minutes: number) {
  return Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}

export function PeriodFilter({
  path,
  filters,
  cashier = false,
}: {
  path: "/dashboard" | "/performance";
  filters: ReportFilters;
  cashier?: boolean;
}) {
  if (cashier) return null;
  const period = filters.period ?? "today";
  return (
    <div className="space-y-3">
      <nav aria-label="Reporting period" className="flex flex-wrap gap-2">
        {Object.entries(periods)
          .filter(([key]) => key !== "custom")
          .map(([key, label]) => (
            <Button
              key={key}
              asChild
              variant={period === key ? "default" : "outline"}
              className="min-h-11 sm:min-h-9"
            >
              <Link
                href={key === "today" ? path : path + "?period=" + key}
                prefetch={false}
                scroll={false}
                aria-current={period === key ? "page" : undefined}
              >
                {label}
              </Link>
            </Button>
          ))}
      </nav>
      <details open={period === "custom"} key={[period, filters.from, filters.to].join("/")}>
        <summary className="text-primary w-fit cursor-pointer text-sm font-medium">
          {periods.custom}
        </summary>
        <Form action={path} scroll={false} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="period" value="custom" />
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="from">From</Label>
            <Input
              id="from"
              name="from"
              type="date"
              required
              defaultValue={typeof filters.from === "string" ? filters.from : ""}
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="to">To</Label>
            <Input
              id="to"
              name="to"
              type="date"
              required
              defaultValue={typeof filters.to === "string" ? filters.to : ""}
            />
          </div>
          <Button type="submit">Apply dates</Button>
        </Form>
      </details>
    </div>
  );
}

export function SalesTotals({
  totals,
  range,
  personal,
  branch,
  showTransactions = false,
}: {
  totals: Totals;
  range: Summary["range"];
  personal: boolean;
  branch: string;
  showTransactions?: boolean;
}) {
  const approvedSales = totals.transactions.toLocaleString("en-GH");
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm wrap-anywhere">
        {branch} · {reportDate(range.from)}
        {range.from !== range.to ? " – " + reportDate(range.to) : ""} · Ghana time
      </p>
      <div
        className={
          showTransactions
            ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1.5fr_0.8fr]"
            : "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        }
      >
        {showTransactions && (
          <StatCard label="Sales" value={approvedSales} icon={<ReceiptText className="size-5" />} />
        )}
        <StatCard
          label="Customers served"
          value={approvedSales}
          icon={<Users className="size-5" />}
        />
        <StatCard
          label="Services"
          value={totals.services.toLocaleString("en-GH")}
          icon={<Scissors className="size-5" />}
        />
        <StatCard
          label={personal ? "Revenue generated" : "Gross revenue"}
          value={formatPesewas(totals.revenue)}
          icon={<Banknote className="size-5" />}
        />
        <StatCard
          label="Voids"
          value={totals.voids.toLocaleString("en-GH")}
          icon={<CircleOff className="size-5" />}
        />
      </div>
      <p className="text-muted-foreground text-sm">
        Each approved sale counts as one customer, even with multiple services.{" "}
        {personal
          ? "Revenue generated is the value of your services. Earnings and commissions are separate."
          : "Gross revenue is the recorded value of approved services."}{" "}
        Voids are excluded from totals.
      </p>
    </div>
  );
}

export function SalesTable({
  label,
  rows,
  hours = false,
}: {
  label: string;
  rows: (Totals & { name: string; id: string; minutes?: number })[];
  hours?: boolean;
}) {
  if (!rows.length)
    return <p className="text-muted-foreground text-sm">No activity for this period.</p>;
  return (
    <div className="bg-card border-border max-h-96 overflow-auto rounded-lg border">
      <Table aria-label={"Sales by " + label} className="tabular-nums [&_tr>*]:px-3">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{label}</TableHead>
            {["Customers", "Services", "Revenue", "Voids", ...(hours ? ["Time worked"] : [])].map(
              (text) => (
                <TableHead key={text} scope="col" className="text-right">
                  {text}
                </TableHead>
              ),
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableHead scope="row" className="min-w-32 wrap-anywhere whitespace-normal">
                {row.name}
              </TableHead>
              <TableCell className="text-right">
                {row.transactions.toLocaleString("en-GH")}
              </TableCell>
              <TableCell className="text-right">{row.services.toLocaleString("en-GH")}</TableCell>
              <TableCell className="text-right">{formatPesewas(row.revenue)}</TableCell>
              <TableCell className="text-right">{row.voids}</TableCell>
              {hours ? (
                <TableCell className="text-right">{worked(row.minutes ?? 0)}</TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export async function DashboardSales({ searchParams }: { searchParams: Promise<ReportFilters> }) {
  const filters = await searchParams;
  const summary = await getSalesSummary(filters);
  if ("unassigned" in summary) return null;
  if ("error" in summary)
    return (
      <>
        <PeriodFilter path="/dashboard" filters={filters} />
        <p role="alert" className="text-destructive text-sm">
          {summary.error}
        </p>
      </>
    );
  return (
    <section className="min-w-0 space-y-5">
      <h2 className="text-lg font-semibold">{summary.personal ? "My sales" : "Sales overview"}</h2>
      <PeriodFilter path="/dashboard" filters={filters} cashier={summary.cashier} />
      <SalesTotals {...summary} showTransactions />
      {summary.operations ? (
        <section className="space-y-3">
          <h3 className="font-semibold">Operating results</h3>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Operational expenses"
              value={formatPesewas(summary.operations.costs)}
              icon={<Wallet className="size-5" />}
            />
            <StatCard
              label="Operational profit or loss"
              value={formatPesewas(summary.operations.profit)}
              icon={<Scale className="size-5" />}
            />
            <StatCard
              label="Operational margin"
              value={
                summary.operations.marginHundredths === null
                  ? "—"
                  : percentage.format(decimal(summary.operations.marginHundredths)) + "%"
              }
              icon={<Percent className="size-5" />}
            />
          </div>
          <p className="text-muted-foreground text-sm">
            Estimated from approved sales less recorded expenses. Margin is unavailable when revenue
            is zero.{" "}
            <Link
              className="text-primary underline underline-offset-4"
              href={"/expenses?from=" + summary.range.from + "&to=" + summary.range.to}
            >
              View expenses
            </Link>
          </p>
        </section>
      ) : null}
      {summary.active ? (
        <section className="space-y-3">
          <h3 className="font-semibold">Active barbers now ({summary.active.length})</h3>
          {summary.active.length ? (
            <ul className="flex flex-wrap gap-2">
              {summary.active.map((person) => (
                <li key={person.id} className="bg-muted rounded-lg px-3 py-2 text-sm wrap-anywhere">
                  {person.name} · {person.branch}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              No barbers are clocked in here right now.
            </p>
          )}
        </section>
      ) : null}
      {summary.barbers ? (
        <section className="space-y-3">
          <h3 className="font-semibold">Sales by barber</h3>
          <SalesTable label="Barber" rows={summary.barbers} />
        </section>
      ) : null}
    </section>
  );
}
